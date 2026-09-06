"""Builds the calculation context consumed by the payroll engine.

The context gathers attendance and approved leave for a period and exposes the
variables salary rule formulas may reference.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.enums import TimeOffStatus, WageType
from app.models.hr import (
    Attendance,
    Contract,
    Employee,
    TimeOffRequest,
    TimeOffType,
    WorkingSchedule,
)
from app.services.schedule_service import WorkingScheduleService

ZERO = Decimal("0")
MONEY = Decimal("0.01")


@dataclass
class AttendanceContext:
    present_days: Decimal = ZERO
    absent_days: Decimal = ZERO
    attendance_hours: Decimal = ZERO
    overtime_hours: Decimal = ZERO
    missing_checkout_days: int = 0
    records: int = 0


@dataclass
class LeaveContext:
    total_leave_days: Decimal = ZERO
    paid_leave_days: Decimal = ZERO
    unpaid_leave_days: Decimal = ZERO
    by_type: dict[str, Decimal] = field(default_factory=dict)


@dataclass
class CalculationContext:
    """Everything a salary rule may reference, plus provenance for warnings."""

    employee: Employee
    contract: Contract
    period_start: date
    period_end: date
    working_days: Decimal
    worked_days: Decimal
    attendance: AttendanceContext
    leave: LeaveContext
    contract_wage: Decimal
    monthly_wage: Decimal
    warnings: list[dict[str, str]] = field(default_factory=list)
    # Values produced by rules already executed, keyed by lowercased rule code.
    computed: dict[str, Decimal] = field(default_factory=dict)

    def variables(self) -> dict[str, Decimal]:
        """Variable namespace exposed to formulas."""
        base: dict[str, Decimal] = {
            "contract_wage": self.contract_wage,
            "monthly_wage": self.monthly_wage,
            "working_days": self.working_days,
            "worked_days": self.worked_days,
            "attendance_hours": self.attendance.attendance_hours,
            "overtime_hours": self.attendance.overtime_hours,
            "present_days": self.attendance.present_days,
            "absent_days": self.attendance.absent_days,
            "leave_days": self.leave.total_leave_days,
            "paid_leave_days": self.leave.paid_leave_days,
            "unpaid_leave_days": self.leave.unpaid_leave_days,
            "attendance_ratio": self.attendance_ratio,
        }
        # Rule outputs (basic, hra, gross, ...) shadow nothing above.
        base.update(self.computed)
        base.setdefault("basic", ZERO)
        base.setdefault("gross", ZERO)
        base.setdefault("net", ZERO)
        return base

    @property
    def attendance_ratio(self) -> Decimal:
        """Proportion of scheduled days actually payable (0..1)."""
        if self.working_days <= 0:
            return Decimal("1")
        ratio = self.worked_days / self.working_days
        return min(ratio, Decimal("1")).quantize(Decimal("0.0001"))

    def add_warning(self, code: str, message: str) -> None:
        self.warnings.append({"code": code, "message": message})


class ContextBuilder:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.schedules = WorkingScheduleService(db)

    def build(
        self,
        employee: Employee,
        contract: Contract,
        period_start: date,
        period_end: date,
    ) -> CalculationContext:
        schedule = self._resolve_schedule(employee, contract)

        working_days = self.schedules.working_days_in_period(
            schedule, period_start, period_end
        )
        attendance = self._attendance_context(employee.id, period_start, period_end)
        leave = self._leave_context(employee.id, period_start, period_end)

        monthly_wage = self._monthly_wage(contract, schedule)

        # Payable days = scheduled days minus unpaid leave. When no attendance
        # has been recorded at all we assume full attendance rather than paying
        # everyone zero, but we flag it.
        worked_days = working_days - leave.unpaid_leave_days
        if attendance.records > 0:
            recorded = attendance.present_days + leave.total_leave_days
            worked_days = min(working_days - leave.unpaid_leave_days, recorded)
        worked_days = max(worked_days, ZERO)

        ctx = CalculationContext(
            employee=employee,
            contract=contract,
            period_start=period_start,
            period_end=period_end,
            working_days=working_days,
            worked_days=worked_days,
            attendance=attendance,
            leave=leave,
            contract_wage=Decimal(contract.wage),
            monthly_wage=monthly_wage,
        )

        if attendance.records == 0:
            ctx.add_warning(
                "NO_ATTENDANCE_RECORDS",
                "No attendance records exist for this period; full attendance assumed.",
            )
        if attendance.missing_checkout_days:
            ctx.add_warning(
                "MISSING_CHECKOUT",
                f"{attendance.missing_checkout_days} attendance record(s) have no check-out.",
            )
        if working_days <= 0:
            ctx.add_warning(
                "NO_WORKING_DAYS",
                "The working schedule yields zero working days for this period.",
            )
        if not employee.has_bank_details:
            ctx.add_warning(
                "MISSING_BANK_DETAILS",
                "Employee is missing bank details required for payment.",
            )
        return ctx

    # -- internals ---------------------------------------------------------

    def _resolve_schedule(
        self, employee: Employee, contract: Contract
    ) -> WorkingSchedule | None:
        """Contract schedule wins over the employee default."""
        if contract.working_schedule_id:
            return self.db.get(WorkingSchedule, contract.working_schedule_id)
        if employee.working_schedule_id:
            return self.db.get(WorkingSchedule, employee.working_schedule_id)
        return None

    @staticmethod
    def _monthly_wage(contract: Contract, schedule: WorkingSchedule | None) -> Decimal:
        """Normalise any wage type to a monthly figure."""
        wage = Decimal(contract.wage)
        wage_type = contract.wage_type

        if wage_type == WageType.MONTHLY:
            return wage.quantize(MONEY)
        if wage_type == WageType.ANNUAL:
            return (wage / Decimal(12)).quantize(MONEY)
        if wage_type == WageType.DAILY:
            return (wage * Decimal(22)).quantize(MONEY)
        if wage_type == WageType.HOURLY:
            weekly = Decimal(schedule.weekly_hours) if schedule else Decimal("40")
            if weekly <= 0:
                weekly = Decimal("40")
            # 52 weeks / 12 months
            return (wage * weekly * Decimal("52") / Decimal("12")).quantize(MONEY)
        return wage.quantize(MONEY)

    def _attendance_context(
        self, employee_id: uuid.UUID, period_start: date, period_end: date
    ) -> AttendanceContext:
        stmt = (
            select(Attendance)
            .where(Attendance.employee_id == employee_id)
            .where(Attendance.date >= period_start)
            .where(Attendance.date <= period_end)
            # Archived records were withdrawn from the register, so they must
            # not contribute worked hours or overtime to anyone's pay.
            .where(Attendance.is_archived.is_(False))
        )
        records = list(self.db.execute(stmt).scalars().all())

        ctx = AttendanceContext(records=len(records))
        for record in records:
            ctx.attendance_hours += Decimal(record.worked_hours or 0)
            ctx.overtime_hours += Decimal(record.overtime_hours or 0)

            if record.status == "ABSENT":
                ctx.absent_days += Decimal(1)
            elif record.status == "HALF_DAY":
                ctx.present_days += Decimal("0.5")
                ctx.absent_days += Decimal("0.5")
            elif record.status == "MISSING_CHECKOUT":
                ctx.missing_checkout_days += 1
                ctx.present_days += Decimal(1)
            else:
                ctx.present_days += Decimal(1)

            if record.check_in is not None and record.check_out is None:
                if record.status != "MISSING_CHECKOUT":
                    ctx.missing_checkout_days += 1
        return ctx

    def _leave_context(
        self, employee_id: uuid.UUID, period_start: date, period_end: date
    ) -> LeaveContext:
        stmt = (
            select(TimeOffRequest, TimeOffType)
            .join(TimeOffType, TimeOffRequest.time_off_type_id == TimeOffType.id)
            .where(TimeOffRequest.employee_id == employee_id)
            .where(TimeOffRequest.status == TimeOffStatus.APPROVED)
            .where(TimeOffRequest.start_date <= period_end)
            .where(TimeOffRequest.end_date >= period_start)
        )
        rows = self.db.execute(stmt).all()

        ctx = LeaveContext()
        for request, off_type in rows:
            # Only the portion of the leave inside the payroll period counts.
            overlap_start = max(request.start_date, period_start)
            overlap_end = min(request.end_date, period_end)
            total_span = (request.end_date - request.start_date).days + 1
            overlap_span = (overlap_end - overlap_start).days + 1

            duration = Decimal(request.duration)
            if total_span > 0 and overlap_span < total_span:
                duration = (
                    duration * Decimal(overlap_span) / Decimal(total_span)
                ).quantize(Decimal("0.01"))

            ctx.total_leave_days += duration
            if off_type.is_paid:
                ctx.paid_leave_days += duration
            else:
                ctx.unpaid_leave_days += duration
            ctx.by_type[off_type.code] = ctx.by_type.get(off_type.code, ZERO) + duration
        return ctx
