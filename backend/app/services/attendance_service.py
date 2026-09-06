"""Attendance: check-in/out, worked-hour derivation, and HR corrections.

Worked, expected and overtime hours are always derived here from the times
and the employee's working schedule - never accepted from the client - so
the Payroll Dashboard and payslip worked-days figures cannot be inflated by
a crafted request.

Every edit to an existing record is a *correction*: it records who changed
it, when, and why (Attendance.corrected_by / corrected_at /
correction_reason), because attendance feeds payroll and a silent edit to a
paid period would be untraceable.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.core.exceptions import (
    DuplicateAttendanceError,
    InvalidAttendanceTimesError,
    NotFoundError,
    ValidationError,
)
from app.core.tenancy import scoped
from app.models.auth import User
from app.models.enums import AttendanceStatus
from app.models.hr import Attendance, Employee
from app.services.archive_service import ArchiveService
from app.services.schedule_service import WorkingScheduleService

ZERO = Decimal("0")

# Worked hours beyond the scheduled day count as overtime; a shortfall this
# size or larger downgrades a day to HALF_DAY.
_HALF_DAY_RATIO = Decimal("0.5")


class AttendanceService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id
        self.schedules = WorkingScheduleService(db, organization_id)

    # -- lookups -------------------------------------------------------------

    def get(self, attendance_id: uuid.UUID) -> Attendance:
        record = self.db.get(Attendance, attendance_id)
        if record is None or record.organization_id != self.organization_id:
            raise NotFoundError("Attendance record not found.")
        return record

    def list(
        self,
        *,
        page: int = 1,
        page_size: int = 25,
        employee_id: uuid.UUID | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        status: str | None = None,
        archived: bool = False,
    ) -> tuple[list[Attendance], int]:
        stmt = scoped(select(Attendance), Attendance, self.organization_id)
        stmt = stmt.where(Attendance.is_archived.is_(archived))
        if employee_id:
            stmt = stmt.where(Attendance.employee_id == employee_id)
        if date_from:
            stmt = stmt.where(Attendance.date >= date_from)
        if date_to:
            stmt = stmt.where(Attendance.date <= date_to)
        if status:
            stmt = stmt.where(Attendance.status == status)

        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()
        stmt = (
            stmt.order_by(Attendance.date.desc(), Attendance.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self.db.execute(stmt).scalars().all()), total

    # -- create --------------------------------------------------------------

    def create(
        self,
        *,
        employee_id: uuid.UUID,
        day: date,
        check_in: time | None,
        check_out: time | None,
        status: str | None = None,
    ) -> Attendance:
        employee = self._employee(employee_id)
        self._assert_no_duplicate(employee_id, day)
        self._assert_times_valid(check_in, check_out)

        if day > date.today():
            raise ValidationError("Attendance cannot be recorded for a future date.")

        record = Attendance(
            organization_id=self.organization_id,
            employee_id=employee_id,
            date=day,
            check_in=check_in,
            check_out=check_out,
        )
        self._recalculate(record, employee, explicit_status=status)
        self.db.add(record)
        self.db.flush()
        return record

    def check_in(self, employee: Employee, at: time | None = None) -> Attendance:
        """Self-service check-in for today. Idempotent-ish: re-checking in on a
        day that already has a record is rejected rather than silently
        overwriting the original arrival time."""
        today = date.today()
        self._assert_no_duplicate(employee.id, today)
        return self.create(
            employee_id=employee.id,
            day=today,
            check_in=at or datetime.now().time().replace(microsecond=0),
            check_out=None,
        )

    def check_out(self, employee: Employee, at: time | None = None) -> Attendance:
        """Self-service check-out: closes today's open record."""
        today = date.today()
        record = self.db.execute(
            select(Attendance)
            .where(Attendance.employee_id == employee.id)
            .where(Attendance.date == today)
            .where(Attendance.is_archived.is_(False))
        ).scalars().first()

        if record is None:
            raise NotFoundError("No check-in found for today; check in first.")
        if record.check_out is not None:
            raise ValidationError("You have already checked out today.")

        record.check_out = at or datetime.now().time().replace(microsecond=0)
        self._assert_times_valid(record.check_in, record.check_out)
        self._recalculate(record, self._employee(employee.id))
        self.db.flush()
        return record

    # -- correct -------------------------------------------------------------

    def correct(
        self,
        record: Attendance,
        data: dict[str, Any],
        *,
        corrected_by: uuid.UUID,
    ) -> Attendance:
        """Applies an authorized manual correction.

        A reason is mandatory: attendance drives payroll worked-days, so an
        unexplained edit to a period that has already been paid would be
        indistinguishable from tampering.
        """
        reason = (data.pop("correction_reason", None) or "").strip()
        if not reason:
            raise ValidationError("A correction reason is required.")

        explicit_status = data.pop("status", None)
        for field, value in data.items():
            setattr(record, field, value)

        self._assert_times_valid(record.check_in, record.check_out)
        self._recalculate(
            record, self._employee(record.employee_id), explicit_status=explicit_status
        )

        record.correction_reason = reason
        record.corrected_by = corrected_by
        record.corrected_at = utcnow()
        self.db.flush()
        return record

    def archive(
        self, record: Attendance, *, actor: User | None = None, reason: str | None = None
    ) -> Attendance:
        """Removes an attendance record from the register, reversibly.

        Attendance drives worked-days and therefore pay, so a record is never
        destroyed: if it was entered in error, archiving takes it out of the
        totals while leaving evidence that it existed and who removed it.
        Correcting the record (see correct()) is usually the better answer.
        """
        return ArchiveService(self.db).archive(record, actor=actor, reason=reason)

    def restore(self, record: Attendance, *, actor: User | None = None) -> Attendance:
        """Returns an archived record to the register.

        Refused when another live record now covers that employee's day -
        archiving frees the day, so a replacement may already exist, and two
        records for one day would double-count worked hours in payroll.
        """
        self._assert_no_duplicate(record.employee_id, record.date)
        return ArchiveService(self.db).restore(record, actor=actor)

    # -- internals -----------------------------------------------------------

    def _employee(self, employee_id: uuid.UUID) -> Employee:
        employee = self.db.get(Employee, employee_id)
        if employee is None or employee.organization_id != self.organization_id:
            raise NotFoundError("Employee not found.")
        return employee

    def _assert_no_duplicate(self, employee_id: uuid.UUID, day: date) -> None:
        existing = self.db.execute(
            select(Attendance)
            .where(Attendance.employee_id == employee_id)
            .where(Attendance.date == day)
            # An archived record does not block re-entering the day: that is
            # precisely how a mistaken entry is corrected.
            .where(Attendance.is_archived.is_(False))
        ).scalars().first()
        if existing is not None:
            raise DuplicateAttendanceError(
                details={"employee_id": str(employee_id), "date": day.isoformat()}
            )

    @staticmethod
    def _assert_times_valid(check_in: time | None, check_out: time | None) -> None:
        if check_in and check_out and check_out <= check_in:
            raise InvalidAttendanceTimesError(
                "Check-out time must be after check-in time."
            )

    def _recalculate(
        self,
        record: Attendance,
        employee: Employee,
        *,
        explicit_status: str | None = None,
    ) -> None:
        """Derives worked/expected/overtime hours and the resulting status.

        Expected hours come from the employee's assigned working schedule, so
        a part-time or shift employee is never measured against a full day.
        """
        schedule = (
            self.schedules.get(employee.working_schedule_id)
            if employee.working_schedule_id
            else None
        )
        expected = WorkingScheduleService.expected_hours_for_date(schedule, record.date)
        record.expected_hours = expected

        if record.check_in and record.check_out:
            base = date(2000, 1, 1)
            worked_minutes = Decimal(
                (
                    datetime.combine(base, record.check_out)
                    - datetime.combine(base, record.check_in)
                ).total_seconds()
            ) / Decimal(60)
            worked = (worked_minutes / Decimal(60)).quantize(Decimal("0.01"))
        else:
            worked = ZERO

        record.worked_hours = worked
        record.overtime_hours = max(worked - expected, ZERO) if expected else ZERO

        # An explicit status from an authorized user wins over the derived one:
        # HR may know a day was approved leave or an excused absence.
        if explicit_status:
            record.status = explicit_status
        else:
            record.status = self._derive_status(record, worked, expected)

    @staticmethod
    def _derive_status(
        record: Attendance, worked: Decimal, expected: Decimal
    ) -> str:
        if record.check_in and not record.check_out:
            return AttendanceStatus.MISSING_CHECKOUT
        if not record.check_in:
            return AttendanceStatus.ABSENT
        if expected <= ZERO:
            # Worked on a non-scheduled day - all of it is overtime.
            return AttendanceStatus.OVERTIME if worked > ZERO else AttendanceStatus.PRESENT
        if worked > expected:
            return AttendanceStatus.OVERTIME
        if worked <= expected * _HALF_DAY_RATIO:
            return AttendanceStatus.HALF_DAY
        return AttendanceStatus.PRESENT
