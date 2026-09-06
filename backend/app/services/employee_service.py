"""Employee domain operations, including the 360-degree overview."""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError
from app.core.tenancy import scoped
from app.models.auth import User
from app.models.enums import (
    ContractStatus,
    EmployeeStatus,
    PayslipStatus,
    TimeOffStatus,
)
from app.models.hr import (
    Attendance,
    Contract,
    Employee,
    TimeOffAllocation,
    TimeOffRequest,
    TimeOffType,
)
from app.models.payroll import Payslip
from app.services.archive_service import ArchiveService
from app.services.contract_resolver import ContractResolver

ZERO = Decimal("0")


class EmployeeService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    # -- CRUD --------------------------------------------------------------

    def get(self, employee_id: uuid.UUID) -> Employee:
        employee = self.db.get(Employee, employee_id)
        if employee is None or employee.organization_id != self.organization_id:
            raise NotFoundError("Employee not found.")
        return employee

    def list(
        self,
        *,
        page: int = 1,
        page_size: int = 25,
        search: str | None = None,
        department: str | None = None,
        status: str | None = None,
        employee_type: str | None = None,
        sort_by: str | None = None,
        sort_order: str = "asc",
        archived: bool = False,
    ) -> tuple[list[Employee], int]:
        """`archived` switches the listing between the active workspace and
        the Archived tab. Archived records are never destroyed - see
        app.services.archive_service."""
        stmt = scoped(select(Employee), Employee, self.organization_id)
        stmt = stmt.where(Employee.is_archived.is_(archived))

        if search:
            like = f"%{search.lower()}%"
            stmt = stmt.where(
                or_(
                    func.lower(Employee.first_name).like(like),
                    func.lower(Employee.last_name).like(like),
                    func.lower(Employee.email).like(like),
                    func.lower(Employee.employee_code).like(like),
                    func.lower(Employee.job_position).like(like),
                )
            )
        if department:
            stmt = stmt.where(Employee.department == department)
        if status:
            stmt = stmt.where(Employee.status == status)
        if employee_type:
            stmt = stmt.where(Employee.employee_type == employee_type)

        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()

        sort_column = {
            "employee_code": Employee.employee_code,
            "first_name": Employee.first_name,
            "last_name": Employee.last_name,
            "department": Employee.department,
            "hire_date": Employee.hire_date,
            "status": Employee.status,
        }.get(sort_by or "", Employee.employee_code)
        stmt = stmt.order_by(
            sort_column.desc() if sort_order == "desc" else sort_column.asc()
        )

        stmt = stmt.offset((page - 1) * page_size).limit(page_size)
        return list(self.db.execute(stmt).scalars().all()), total

    def create(self, data: dict[str, Any]) -> Employee:
        email = data.get("email")
        if email and self._email_taken(email):
            raise ConflictError(f"An employee with email {email} already exists.")

        code = data.get("employee_code") or self._next_code()
        if self.db.execute(
            scoped(select(Employee), Employee, self.organization_id).where(
                Employee.employee_code == code
            )
        ).scalars().first():
            raise ConflictError(f"Employee code {code} is already in use.")

        data["employee_code"] = code
        data["organization_id"] = self.organization_id
        employee = Employee(**data)
        self.db.add(employee)
        self.db.flush()
        return employee

    def update(self, employee: Employee, data: dict[str, Any]) -> Employee:
        new_email = data.get("email")
        if new_email and new_email != employee.email and self._email_taken(new_email):
            raise ConflictError(f"An employee with email {new_email} already exists.")

        for field, value in data.items():
            setattr(employee, field, value)
        self.db.flush()
        return employee

    # -- lifecycle: archive instead of delete ------------------------------
    #
    # There is no delete() on this service any more. An employee is the root
    # of payslips, contracts, attendance and leave history; destroying one
    # would take all of it. The reversible actions below cover every reason
    # someone would previously have reached for "delete".

    def archive(
        self, employee: Employee, *, actor: User | None = None, reason: str | None = None
    ) -> Employee:
        """Removes an employee from the active workspace, reversibly.

        An employee still on an ACTIVE contract cannot be archived: ending
        the employment relationship is a deliberate, separate act
        (terminate()), and archiving first would hide someone who is still
        being paid.
        """
        active_contract = self.db.execute(
            select(func.count())
            .select_from(Contract)
            .where(Contract.employee_id == employee.id)
            .where(Contract.status == str(ContractStatus.ACTIVE))
        ).scalar_one()
        if active_contract:
            raise ConflictError(
                "This employee still has an active contract. Terminate the "
                "contract first, then archive the employee.",
                code="EMPLOYEE_HAS_ACTIVE_CONTRACT",
            )
        return ArchiveService(self.db).archive(employee, actor=actor, reason=reason)

    def restore(self, employee: Employee, *, actor: User | None = None) -> Employee:
        """Returns an archived employee to the active workspace."""
        return ArchiveService(self.db).restore(employee, actor=actor)

    def terminate(
        self,
        employee: Employee,
        *,
        termination_date: date | None = None,
        reason: str | None = None,
    ) -> Employee:
        """Ends employment: sets TERMINATED and closes any active contract.

        Payroll history is untouched - a terminated employee keeps every
        payslip they ever received, which is exactly why this exists instead
        of a delete.
        """
        if employee.status == str(EmployeeStatus.TERMINATED):
            raise ConflictError(
                "This employee is already terminated.", code="ALREADY_TERMINATED"
            )
        effective = termination_date or date.today()
        employee.status = str(EmployeeStatus.TERMINATED)
        employee.termination_date = effective

        contracts = self.db.execute(
            select(Contract)
            .where(Contract.employee_id == employee.id)
            .where(Contract.status == str(ContractStatus.ACTIVE))
        ).scalars().all()
        for contract in contracts:
            contract.status = str(ContractStatus.TERMINATED)
            if contract.end_date is None or contract.end_date > effective:
                contract.end_date = effective
        # `reason` is recorded by the router in the audit log rather than on
        # the employee row - Employee has no free-text notes column, and the
        # audit trail is where a termination reason belongs anyway.

        self.db.flush()
        return employee

    def reactivate(self, employee: Employee) -> Employee:
        """Brings a terminated or inactive employee back to ACTIVE.

        Their previous contracts stay closed - a returning employee gets a
        new contract, which keeps the payroll history of each engagement
        separate and correct.
        """
        if employee.status == str(EmployeeStatus.ACTIVE):
            raise ConflictError(
                "This employee is already active.", code="ALREADY_ACTIVE"
            )
        employee.status = str(EmployeeStatus.ACTIVE)
        employee.termination_date = None
        self.db.flush()
        return employee

    def set_status(self, employee: Employee, status: str) -> Employee:
        """Moves an employee between ACTIVE / ON_LEAVE / INACTIVE.

        TERMINATED is deliberately not settable here - it has side effects
        on contracts and goes through terminate() so those can never be
        skipped.
        """
        allowed = {
            str(EmployeeStatus.ACTIVE),
            str(EmployeeStatus.ON_LEAVE),
            str(EmployeeStatus.INACTIVE),
        }
        if status not in allowed:
            raise ConflictError(
                f"'{status}' cannot be set here. Use terminate() to end employment.",
                code="INVALID_STATUS_TRANSITION",
            )
        employee.status = status
        if status == str(EmployeeStatus.ACTIVE):
            employee.termination_date = None
        self.db.flush()
        return employee

    # -- 360 overview ------------------------------------------------------

    def overview(self, employee: Employee) -> dict[str, Any]:
        """Everything the employee profile screen needs, in one round trip."""
        today = date.today()
        period_start = today.replace(day=1)

        contracts = list(
            self.db.execute(
                select(Contract)
                .where(Contract.employee_id == employee.id)
                .order_by(Contract.start_date.desc())
            ).scalars().all()
        )
        active_contract = next(
            (c for c in contracts if c.status == ContractStatus.ACTIVE), None
        )

        attendance_summary = self._attendance_summary(
            employee.id, period_start, today
        )
        time_off_summary = self._time_off_summary(employee.id)
        allocation_summary = self._allocation_summary(employee.id)
        payroll_summary, latest = self._payroll_summary(employee.id)

        return {
            "employee": employee,
            "active_contract": active_contract,
            "contracts_count": len(contracts),
            "attendance_summary": attendance_summary,
            "time_off_summary": time_off_summary,
            "allocation_summary": allocation_summary,
            "payroll_summary": payroll_summary,
            "latest_payslip": latest,
            "warnings": self._warnings(employee, active_contract, today),
        }

    def payroll_history(self, employee_id: uuid.UUID) -> list[dict[str, Any]]:
        payslips = list(
            self.db.execute(
                select(Payslip)
                .where(Payslip.employee_id == employee_id)
                .order_by(Payslip.period_start.desc())
            ).scalars().all()
        )
        history: list[dict[str, Any]] = []
        for slip in payslips:
            payment_status = None
            if slip.payments:
                payment_status = slip.payments[-1].status
            history.append(
                {
                    "payslip_id": slip.id,
                    "reference": slip.reference,
                    "period_start": slip.period_start,
                    "period_end": slip.period_end,
                    "contract_id": slip.contract_id,
                    "salary_structure_id": slip.salary_structure_id,
                    "gross_salary": slip.gross_salary,
                    "total_deductions": slip.total_deductions,
                    "net_salary": slip.net_salary,
                    "status": slip.status,
                    "payment_status": payment_status,
                }
            )
        return history

    # -- internals ---------------------------------------------------------

    def _email_taken(self, email: str) -> bool:
        stmt = scoped(select(Employee), Employee, self.organization_id).where(
            Employee.email == email
        )
        return self.db.execute(stmt).scalars().first() is not None

    def _next_code(self) -> str:
        stmt = scoped(
            select(func.count()).select_from(Employee), Employee, self.organization_id
        )
        count = self.db.execute(stmt).scalar_one()
        return f"EMP-{1001 + count}"

    def _attendance_summary(
        self, employee_id: uuid.UUID, start: date, end: date
    ) -> dict[str, Any]:
        rows = list(
            self.db.execute(
                select(Attendance)
                .where(Attendance.employee_id == employee_id)
                .where(Attendance.date >= start)
                .where(Attendance.date <= end)
                .where(Attendance.is_archived.is_(False))
            ).scalars().all()
        )
        present = sum(1 for r in rows if r.status in ("PRESENT", "LATE", "OVERTIME"))
        absent = sum(1 for r in rows if r.status == "ABSENT")
        missing_checkout = sum(1 for r in rows if r.status == "MISSING_CHECKOUT")
        worked_hours = sum((Decimal(r.worked_hours or 0) for r in rows), ZERO)
        overtime = sum((Decimal(r.overtime_hours or 0) for r in rows), ZERO)
        rate = (Decimal(present) / Decimal(len(rows)) * 100) if rows else ZERO

        return {
            "period_start": start,
            "period_end": end,
            "records": len(rows),
            "present_days": present,
            "absent_days": absent,
            "missing_checkout_days": missing_checkout,
            "worked_hours": worked_hours,
            "overtime_hours": overtime,
            "attendance_rate": rate.quantize(Decimal("0.1")),
        }

    def _time_off_summary(self, employee_id: uuid.UUID) -> dict[str, Any]:
        rows = list(
            self.db.execute(
                select(TimeOffRequest).where(TimeOffRequest.employee_id == employee_id)
            ).scalars().all()
        )
        return {
            "total_requests": len(rows),
            "pending": sum(1 for r in rows if r.status == TimeOffStatus.SUBMITTED),
            "approved": sum(1 for r in rows if r.status == TimeOffStatus.APPROVED),
            "refused": sum(1 for r in rows if r.status == TimeOffStatus.REFUSED),
            "approved_days": sum(
                (Decimal(r.duration) for r in rows if r.status == TimeOffStatus.APPROVED),
                ZERO,
            ),
        }

    def _allocation_summary(self, employee_id: uuid.UUID) -> list[dict[str, Any]]:
        rows = self.db.execute(
            select(TimeOffAllocation, TimeOffType)
            .join(TimeOffType, TimeOffAllocation.time_off_type_id == TimeOffType.id)
            .where(TimeOffAllocation.employee_id == employee_id)
        ).all()
        return [
            {
                "allocation_id": alloc.id,
                "type_code": off_type.code,
                "type_name": off_type.name,
                "allocated": Decimal(alloc.allocated_amount),
                "taken": Decimal(alloc.taken_amount),
                "remaining": alloc.remaining_amount,
                "validity_start": alloc.validity_start,
                "validity_end": alloc.validity_end,
            }
            for alloc, off_type in rows
        ]

    def _payroll_summary(
        self, employee_id: uuid.UUID
    ) -> tuple[dict[str, Any], Payslip | None]:
        payslips = list(
            self.db.execute(
                select(Payslip)
                .where(Payslip.employee_id == employee_id)
                .order_by(Payslip.period_start.desc())
            ).scalars().all()
        )
        finalized = [
            p for p in payslips if p.status in (PayslipStatus.VALIDATED, PayslipStatus.PAID)
        ]
        total_net = sum((Decimal(p.net_salary) for p in finalized), ZERO)
        summary = {
            "payslip_count": len(payslips),
            "finalized_count": len(finalized),
            "total_net_paid": total_net,
            "average_net": (
                (total_net / Decimal(len(finalized))).quantize(Decimal("0.01"))
                if finalized
                else ZERO
            ),
        }
        return summary, payslips[0] if payslips else None

    def _warnings(
        self, employee: Employee, active_contract: Contract | None, today: date
    ) -> list[dict[str, str]]:
        warnings: list[dict[str, str]] = []
        if not employee.has_bank_details:
            warnings.append(
                {
                    "code": "MISSING_BANK_DETAILS",
                    "severity": "WARNING",
                    "message": "Bank details are missing; payment cannot be processed.",
                }
            )
        if active_contract is None and employee.status == EmployeeStatus.ACTIVE:
            warnings.append(
                {
                    "code": "NO_ACTIVE_CONTRACT",
                    "severity": "ERROR",
                    "message": "Employee is active but has no active contract.",
                }
            )
        if active_contract and active_contract.end_date:
            days_left = (active_contract.end_date - today).days
            if 0 <= days_left <= 30:
                warnings.append(
                    {
                        "code": "CONTRACT_EXPIRING",
                        "severity": "WARNING",
                        "message": f"Contract expires in {days_left} day(s).",
                    }
                )
        overlaps = ContractResolver(self.db).detect_overlaps(employee.id)
        if overlaps:
            warnings.append(
                {
                    "code": "CONCURRENT_CONTRACTS",
                    "severity": "ERROR",
                    "message": f"{len(overlaps)} overlapping active contract pair(s) detected.",
                }
            )
        return warnings
