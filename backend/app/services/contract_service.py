"""Contract CRUD.

Read-side period resolution lives in ContractResolver; this service owns the
write side and, critically, refuses to *create* the ambiguity the resolver
would later have to fail on: two ACTIVE contracts covering the same day for
one employee make payroll undecidable, so they are rejected at write time
rather than discovered during a pay run.
"""

from __future__ import annotations

import uuid
from datetime import date
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.core.tenancy import scoped
from app.models.enums import ContractStatus
from app.models.hr import Contract, Employee
from app.models.payroll import Payslip, SalaryStructure


class ContractService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    # -- lookups -------------------------------------------------------------

    def get(self, contract_id: uuid.UUID) -> Contract:
        contract = self.db.get(Contract, contract_id)
        if contract is None or contract.organization_id != self.organization_id:
            raise NotFoundError("Contract not found.")
        return contract

    def list(
        self,
        *,
        page: int = 1,
        page_size: int = 25,
        employee_id: uuid.UUID | None = None,
        status: str | None = None,
        active_on: date | None = None,
    ) -> tuple[list[Contract], int]:
        stmt = scoped(select(Contract), Contract, self.organization_id)
        if employee_id:
            stmt = stmt.where(Contract.employee_id == employee_id)
        if status:
            stmt = stmt.where(Contract.status == status)
        if active_on:
            stmt = stmt.where(Contract.start_date <= active_on).where(
                or_(Contract.end_date.is_(None), Contract.end_date >= active_on)
            )

        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()
        stmt = (
            stmt.order_by(Contract.start_date.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self.db.execute(stmt).scalars().all()), total

    # -- writes --------------------------------------------------------------

    def create(self, data: dict[str, Any]) -> Contract:
        employee = self._employee(data["employee_id"])
        self._validate_references(data)
        self._assert_dates_ordered(data.get("start_date"), data.get("end_date"))

        number = data.get("contract_number") or self._next_number()
        if self._number_taken(number):
            raise ConflictError(f"Contract number {number} is already in use.")

        data["contract_number"] = number
        data["organization_id"] = self.organization_id

        contract = Contract(**data)
        if contract.status == ContractStatus.ACTIVE:
            self._assert_no_active_overlap(contract)

        self.db.add(contract)
        self.db.flush()
        return contract

    def update(self, contract: Contract, data: dict[str, Any]) -> Contract:
        self._validate_references(data)

        start = data.get("start_date", contract.start_date)
        end = data.get("end_date", contract.end_date) if "end_date" in data else contract.end_date
        self._assert_dates_ordered(start, end)

        for field, value in data.items():
            setattr(contract, field, value)

        if contract.status == ContractStatus.ACTIVE:
            self._assert_no_active_overlap(contract)

        self.db.flush()
        return contract

    def delete(self, contract: Contract) -> None:
        """Contracts referenced by a payslip are payroll history and stay put.

        Payslip.contract_id is ON DELETE RESTRICT, so this would fail at the
        database anyway; catching it here returns a useful message instead of
        an integrity error.
        """
        used = self.db.execute(
            select(func.count())
            .select_from(Payslip)
            .where(Payslip.contract_id == contract.id)
        ).scalar_one()
        if used:
            raise ConflictError(
                "Contract is referenced by payroll history and cannot be deleted. "
                "Set its status to TERMINATED or EXPIRED instead.",
                code="CONTRACT_HAS_PAYROLL_HISTORY",
            )
        self.db.delete(contract)
        self.db.flush()

    # -- internals -----------------------------------------------------------

    def _employee(self, employee_id: uuid.UUID) -> Employee:
        employee = self.db.get(Employee, employee_id)
        if employee is None or employee.organization_id != self.organization_id:
            raise NotFoundError("Employee not found.")
        return employee

    def _validate_references(self, data: dict[str, Any]) -> None:
        """Cross-tenant guard: a contract must never point at another org's
        salary structure or working schedule."""
        structure_id = data.get("salary_structure_id")
        if structure_id:
            structure = self.db.get(SalaryStructure, structure_id)
            if structure is None or structure.organization_id != self.organization_id:
                raise NotFoundError("Salary structure not found.")

        schedule_id = data.get("working_schedule_id")
        if schedule_id:
            from app.models.hr import WorkingSchedule

            schedule = self.db.get(WorkingSchedule, schedule_id)
            if schedule is None or schedule.organization_id != self.organization_id:
                raise NotFoundError("Working schedule not found.")

    @staticmethod
    def _assert_dates_ordered(start: date | None, end: date | None) -> None:
        if start and end and end < start:
            raise ValidationError("end_date must be on or after start_date.")

    def _assert_no_active_overlap(self, contract: Contract) -> None:
        """Rejects a second ACTIVE contract covering any of the same days.

        This is the write-time counterpart to
        ContractResolver.detect_overlaps: keeping it out of the data means a
        pay run never has to guess which of two concurrent contracts applies.
        """
        stmt = (
            select(Contract)
            .where(Contract.employee_id == contract.employee_id)
            .where(Contract.status == ContractStatus.ACTIVE)
            .where(Contract.start_date <= (contract.end_date or date.max))
            .where(
                or_(
                    Contract.end_date.is_(None),
                    Contract.end_date >= contract.start_date,
                )
            )
        )
        if contract.id is not None:
            stmt = stmt.where(Contract.id != contract.id)

        clash = self.db.execute(stmt).scalars().first()
        if clash is not None:
            raise ConflictError(
                "This employee already has an active contract covering that period "
                f"({clash.contract_number}). Payroll cannot resolve two concurrent "
                "active contracts - end the existing one first.",
                code="CONCURRENT_ACTIVE_CONTRACTS",
                details={
                    "conflicting_contract_id": str(clash.id),
                    "conflicting_contract_number": clash.contract_number,
                    "conflicting_start_date": clash.start_date.isoformat(),
                    "conflicting_end_date": (
                        clash.end_date.isoformat() if clash.end_date else None
                    ),
                },
            )

    def _number_taken(self, number: str) -> bool:
        stmt = scoped(select(Contract), Contract, self.organization_id).where(
            Contract.contract_number == number
        )
        return self.db.execute(stmt).scalars().first() is not None

    def _next_number(self) -> str:
        stmt = scoped(
            select(func.count()).select_from(Contract), Contract, self.organization_id
        )
        count = self.db.execute(stmt).scalar_one()
        return f"CTR-{1001 + count}"
