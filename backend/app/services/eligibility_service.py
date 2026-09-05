"""Determines, per employee, whether a payroll period can be computed.

Never a blind "include everyone active" - every exclusion carries a
structured, explainable reason so the payrun wizard can show the user
exactly why someone was left out instead of silently dropping them.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.tenancy import scoped
from app.models.enums import EmployeeStatus
from app.models.hr import Contract, Employee
from app.services.contract_resolver import ContractResolver


@dataclass
class EligibilityReason:
    code: str
    message: str


@dataclass
class EligibleEmployee:
    employee: Employee
    contract: Contract


@dataclass
class IneligibleEmployee:
    employee: Employee
    reasons: list[EligibilityReason] = field(default_factory=list)


@dataclass
class EligibilityReport:
    period_start: date
    period_end: date
    total_active_employees: int
    eligible: list[EligibleEmployee]
    ineligible: list[IneligibleEmployee]


class PayrollEligibilityService:
    """Screens the employee population for a payroll period before computing."""

    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id
        self.resolver = ContractResolver(db)

    def evaluate(
        self,
        period_start: date,
        period_end: date,
        *,
        employee_ids: list[uuid.UUID] | None = None,
        required_structure_id: uuid.UUID | None = None,
    ) -> EligibilityReport:
        stmt = scoped(select(Employee), Employee, self.organization_id).where(
            Employee.status.in_(
                (EmployeeStatus.ACTIVE, EmployeeStatus.ON_LEAVE)
            )
        )
        if employee_ids is not None:
            stmt = stmt.where(Employee.id.in_(employee_ids))
        employees = list(self.db.execute(stmt.order_by(Employee.employee_code)).scalars().all())

        eligible: list[EligibleEmployee] = []
        ineligible: list[IneligibleEmployee] = []

        for employee in employees:
            reasons = self._check(employee, period_start, period_end, required_structure_id)
            if reasons:
                ineligible.append(IneligibleEmployee(employee=employee, reasons=reasons))
                continue

            resolution = self.resolver.try_resolve(employee.id, period_start, period_end)
            eligible.append(EligibleEmployee(employee=employee, contract=resolution.contract))

        return EligibilityReport(
            period_start=period_start,
            period_end=period_end,
            total_active_employees=len(employees),
            eligible=eligible,
            ineligible=ineligible,
        )

    # -- internals ---------------------------------------------------------

    def _check(
        self,
        employee: Employee,
        period_start: date,
        period_end: date,
        required_structure_id: uuid.UUID | None,
    ) -> list[EligibilityReason]:
        reasons: list[EligibilityReason] = []

        resolution = self.resolver.try_resolve(employee.id, period_start, period_end)
        if not resolution.ok:
            reasons.append(
                EligibilityReason(
                    code="NO_APPLICABLE_CONTRACT"
                    if "concurrent" not in (resolution.reason or "").lower()
                    else "CONCURRENT_CONTRACTS",
                    message=resolution.reason or "No applicable contract for this period.",
                )
            )
            # Everything below needs a resolved contract; stop here.
            return reasons

        contract = resolution.contract
        if not employee.has_bank_details:
            reasons.append(
                EligibilityReason(
                    code="MISSING_BANK_DETAILS",
                    message="Employee has no bank account number / IFSC on file.",
                )
            )

        if contract.salary_structure_id is None:
            reasons.append(
                EligibilityReason(
                    code="MISSING_SALARY_STRUCTURE",
                    message="The applicable contract has no salary structure assigned.",
                )
            )
        elif (
            required_structure_id is not None
            and contract.salary_structure_id != required_structure_id
        ):
            reasons.append(
                EligibilityReason(
                    code="STRUCTURE_MISMATCH",
                    message=(
                        "Employee's contract uses a different salary structure than "
                        "the one selected for this payrun."
                    ),
                )
            )

        return reasons
