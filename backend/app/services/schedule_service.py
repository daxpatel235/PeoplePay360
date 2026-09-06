"""Working schedule calculations.

weekly_hours is always derived from the day rows - never trusted from input.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.core.tenancy import scoped
from app.models.auth import User
from app.models.hr import Contract, Employee, WorkingSchedule, WorkingScheduleDay
from app.services.archive_service import ArchiveService


def day_duration_hours(
    start: time | None, end: time | None, break_minutes: int
) -> Decimal:
    """Net working hours for one day, after subtracting the break."""
    if start is None or end is None:
        return Decimal("0")

    base = date(2000, 1, 1)
    start_dt = datetime.combine(base, start)
    end_dt = datetime.combine(base, end)
    if end_dt <= start_dt:
        raise ValidationError("End time must be after start time.")

    gross_minutes = Decimal((end_dt - start_dt).total_seconds()) / Decimal(60)
    if Decimal(break_minutes) > gross_minutes:
        raise ValidationError("Break duration cannot exceed the working duration.")

    net_minutes = gross_minutes - Decimal(break_minutes)
    return (net_minutes / Decimal(60)).quantize(Decimal("0.01"))


def validate_days(days: list[WorkingScheduleDay]) -> None:
    seen: set[int] = set()
    for day in days:
        if day.weekday < 0 or day.weekday > 6:
            raise ValidationError(f"Invalid weekday {day.weekday}; must be 0-6.")
        if day.weekday in seen:
            raise ValidationError(f"Duplicate entry for weekday {day.weekday}.")
        seen.add(day.weekday)
        if day.is_working_day:
            if day.start_time is None or day.end_time is None:
                raise ValidationError(
                    f"Weekday {day.weekday} is a working day and needs start and end times."
                )
            # Raises if the range or break is invalid.
            day_duration_hours(day.start_time, day.end_time, day.break_minutes or 0)


class WorkingScheduleService:
    def __init__(self, db: Session, organization_id: uuid.UUID | None = None) -> None:
        """organization_id is optional here because internal payroll callers
        (ContextBuilder) already hold an org-verified schedule reached via an
        org-verified contract/employee, and only need the pure calculation
        helpers below - not a fresh, unchecked lookup by raw id. Any router
        exposing WorkingScheduleService.get() directly to a client-supplied
        id MUST construct this with organization_id set.
        """
        self.db = db
        self.organization_id = organization_id

    def get(self, schedule_id: uuid.UUID) -> WorkingSchedule:
        schedule = self.db.get(WorkingSchedule, schedule_id)
        if schedule is None or (
            self.organization_id is not None
            and schedule.organization_id != self.organization_id
        ):
            raise NotFoundError("Working schedule not found.")
        return schedule

    def list(
        self, *, active_only: bool = True, archived: bool = False
    ) -> list[WorkingSchedule]:
        """Every working schedule in the organization - the source for any
        "assign a schedule" dropdown. Client-facing, so organization_id must
        be set (see __init__).

        `active_only` and `archived` are different axes: `active` is whether
        a schedule is offered for new assignments, `archived` is whether it
        appears in the workspace at all. The Archived tab passes
        archived=True with active_only=False.
        """
        if self.organization_id is None:
            raise ValueError("list() requires organization_id to be set.")
        stmt = scoped(select(WorkingSchedule), WorkingSchedule, self.organization_id)
        stmt = stmt.where(WorkingSchedule.is_archived.is_(archived))
        if active_only:
            stmt = stmt.where(WorkingSchedule.active.is_(True))
        return list(self.db.execute(stmt.order_by(WorkingSchedule.name)).scalars().all())

    # -- writes ------------------------------------------------------------

    def create(self, data: dict) -> WorkingSchedule:
        """Creates a schedule and its weekly day pattern.

        weekly_hours is always derived from the day rows, never taken from
        the payload - see refresh_weekly_hours.
        """
        self._require_org()
        days_data = data.pop("days", []) or []

        code = (data.get("code") or "").strip().upper()
        if self._code_taken(code):
            raise ConflictError(f"Working schedule code {code} is already in use.")
        data["code"] = code
        data["organization_id"] = self.organization_id

        schedule = WorkingSchedule(**data)
        schedule.days = [WorkingScheduleDay(**dict(d)) for d in days_data]

        self.refresh_weekly_hours(schedule)
        self.db.add(schedule)
        self.db.flush()
        return schedule

    def update(self, schedule: WorkingSchedule, data: dict) -> WorkingSchedule:
        """Updates a schedule; supplying `days` replaces the whole weekly
        pattern, so the derived weekly_hours always matches what is stored."""
        self._require_org()
        days_data = data.pop("days", None)

        for field, value in data.items():
            setattr(schedule, field, value)

        if days_data is not None:
            # Delete the old rows and flush before inserting the replacements:
            # (working_schedule_id, weekday) is unique, and without the flush
            # SQLAlchemy can order the inserts before the orphan deletes and
            # trip that constraint.
            schedule.days.clear()
            self.db.flush()
            schedule.days = [WorkingScheduleDay(**dict(d)) for d in days_data]

        self.refresh_weekly_hours(schedule)
        self.db.flush()
        return schedule

    # -- lifecycle: archive, never delete ----------------------------------

    def archive(
        self,
        schedule: WorkingSchedule,
        *,
        actor: User | None = None,
        reason: str | None = None,
    ) -> WorkingSchedule:
        """Refused while employees or contracts still point at the schedule.

        Both FKs are ON DELETE SET NULL, so removing the schedule from under
        them would silently change how their attendance and payroll are
        measured. Reassign those records first, then archive.
        """
        self._require_org()
        employees = self.db.execute(
            select(func.count())
            .select_from(Employee)
            .where(Employee.working_schedule_id == schedule.id)
        ).scalar_one()
        contracts = self.db.execute(
            select(func.count())
            .select_from(Contract)
            .where(Contract.working_schedule_id == schedule.id)
        ).scalar_one()

        if employees or contracts:
            raise ConflictError(
                f"Schedule is assigned to {employees} employee(s) and "
                f"{contracts} contract(s), so it cannot be archived. Move them "
                f"to another schedule first, or just deactivate this one to "
                f"stop it being offered for new assignments.",
                code="SCHEDULE_IN_USE",
                details={"employees": employees, "contracts": contracts},
            )

        return ArchiveService(self.db).archive(schedule, actor=actor, reason=reason)

    def restore(
        self, schedule: WorkingSchedule, *, actor: User | None = None
    ) -> WorkingSchedule:
        return ArchiveService(self.db).restore(schedule, actor=actor)

    def set_active(self, schedule: WorkingSchedule, active: bool) -> WorkingSchedule:
        """Deactivating stops a schedule being offered for NEW assignments
        while leaving everyone already on it exactly where they are - the
        gentler alternative to archiving, and always available."""
        schedule.active = active
        self.db.flush()
        return schedule

    def duplicate(self, schedule: WorkingSchedule, *, code: str, name: str) -> WorkingSchedule:
        """Copies a schedule and all seven of its day rows.

        Building a variant (a 4-day week, a later start) from an existing
        pattern is far more common than defining one from scratch.
        """
        self._require_org()
        if self._code_taken(code):
            raise ConflictError(f"Schedule code {code} is already in use.")

        clone = WorkingSchedule(
            organization_id=self.organization_id,
            code=code,
            name=name,
            schedule_type=schedule.schedule_type,
            timezone=schedule.timezone,
            active=True,
            description=schedule.description,
        )
        for day in schedule.days:
            clone.days.append(
                WorkingScheduleDay(
                    weekday=day.weekday,
                    is_working_day=day.is_working_day,
                    start_time=day.start_time,
                    end_time=day.end_time,
                    break_minutes=day.break_minutes,
                )
            )
        self.db.add(clone)
        self.db.flush()
        self.refresh_weekly_hours(clone)
        self.db.flush()
        return clone

    def _require_org(self) -> None:
        if self.organization_id is None:
            raise ValueError("This operation requires organization_id to be set.")

    def _code_taken(self, code: str) -> bool:
        stmt = scoped(
            select(WorkingSchedule), WorkingSchedule, self.organization_id
        ).where(WorkingSchedule.code == code)
        return self.db.execute(stmt).scalars().first() is not None

    def calculate_weekly_hours(self, schedule_id: uuid.UUID) -> Decimal:
        schedule = self.get(schedule_id)
        return self.compute_weekly_hours(schedule.days)

    @staticmethod
    def compute_weekly_hours(days: list[WorkingScheduleDay]) -> Decimal:
        total = Decimal("0")
        for day in days:
            if day.is_working_day:
                total += day_duration_hours(
                    day.start_time, day.end_time, day.break_minutes or 0
                )
        return total.quantize(Decimal("0.01"))

    def refresh_weekly_hours(self, schedule: WorkingSchedule) -> WorkingSchedule:
        validate_days(schedule.days)
        schedule.weekly_hours = self.compute_weekly_hours(schedule.days)
        return schedule

    # -- period helpers used by payroll ------------------------------------

    @staticmethod
    def working_days_in_period(
        schedule: WorkingSchedule | None, period_start: date, period_end: date
    ) -> Decimal:
        """Count scheduled working days in the period.

        Falls back to a Mon-Fri week when no schedule is assigned, so payroll
        can still compute rather than dividing by zero.
        """
        working_weekdays = _working_weekdays(schedule)
        count = 0
        current = period_start
        while current <= period_end:
            if current.weekday() in working_weekdays:
                count += 1
            current += timedelta(days=1)
        return Decimal(count)

    @staticmethod
    def expected_hours_for_date(schedule: WorkingSchedule | None, day: date) -> Decimal:
        """Scheduled hours for a specific calendar date."""
        if schedule is None:
            return Decimal("8") if day.weekday() < 5 else Decimal("0")
        for row in schedule.days:
            if row.weekday == day.weekday():
                if not row.is_working_day:
                    return Decimal("0")
                return day_duration_hours(
                    row.start_time, row.end_time, row.break_minutes or 0
                )
        return Decimal("0")

    @staticmethod
    def is_working_day(schedule: WorkingSchedule | None, day: date) -> bool:
        return day.weekday() in _working_weekdays(schedule)


def _working_weekdays(schedule: WorkingSchedule | None) -> set[int]:
    if schedule is None:
        return {0, 1, 2, 3, 4}
    working = {d.weekday for d in schedule.days if d.is_working_day}
    return working or {0, 1, 2, 3, 4}
