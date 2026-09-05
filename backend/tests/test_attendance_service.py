"""Attendance: derived hours, status inference, and audited corrections."""

from __future__ import annotations

from datetime import date, time, timedelta
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.core.exceptions import (
    DuplicateAttendanceError,
    InvalidAttendanceTimesError,
    NotFoundError,
    ValidationError,
)
from app.models.auth import Organization
from app.models.enums import AttendanceStatus
from app.models.hr import Employee
from app.services.attendance_service import AttendanceService


def _service(db: Session, org: Organization) -> AttendanceService:
    return AttendanceService(db, org.id)


def test_worked_hours_derived_from_times_not_client(
    db: Session, org: Organization, employee: Employee
):
    """The schedule is 09:30-18:30 with a 60m break = 8 expected hours."""
    record = _service(db, org).create(
        employee_id=employee.id,
        day=date(2024, 3, 4),  # a Monday
        check_in=time(9, 30),
        check_out=time(18, 30),
    )

    # 9 gross hours; the break belongs to expected, not to time-at-desk.
    assert record.worked_hours == Decimal("9.00")
    assert record.expected_hours == Decimal("8.00")
    assert record.overtime_hours == Decimal("1.00")
    assert record.status == AttendanceStatus.OVERTIME


def test_short_day_is_half_day(db: Session, org: Organization, employee: Employee):
    record = _service(db, org).create(
        employee_id=employee.id,
        day=date(2024, 3, 4),
        check_in=time(9, 30),
        check_out=time(12, 30),  # 3h against 8h expected
    )
    assert record.worked_hours == Decimal("3.00")
    assert record.status == AttendanceStatus.HALF_DAY


def test_missing_checkout_is_flagged(db: Session, org: Organization, employee: Employee):
    record = _service(db, org).create(
        employee_id=employee.id,
        day=date(2024, 3, 4),
        check_in=time(9, 30),
        check_out=None,
    )
    assert record.status == AttendanceStatus.MISSING_CHECKOUT
    assert record.worked_hours == Decimal("0")


def test_work_on_non_scheduled_day_is_all_overtime(
    db: Session, org: Organization, employee: Employee
):
    record = _service(db, org).create(
        employee_id=employee.id,
        day=date(2024, 3, 9),  # Saturday - not a working day
        check_in=time(10, 0),
        check_out=time(14, 0),
    )
    assert record.expected_hours == Decimal("0")
    assert record.status == AttendanceStatus.OVERTIME


def test_duplicate_entry_for_same_day_rejected(
    db: Session, org: Organization, employee: Employee
):
    service = _service(db, org)
    service.create(
        employee_id=employee.id, day=date(2024, 3, 4),
        check_in=time(9, 30), check_out=time(18, 30),
    )
    with pytest.raises(DuplicateAttendanceError):
        service.create(
            employee_id=employee.id, day=date(2024, 3, 4),
            check_in=time(10, 0), check_out=time(17, 0),
        )


def test_checkout_before_checkin_rejected(
    db: Session, org: Organization, employee: Employee
):
    with pytest.raises(InvalidAttendanceTimesError):
        _service(db, org).create(
            employee_id=employee.id, day=date(2024, 3, 4),
            check_in=time(18, 0), check_out=time(9, 0),
        )


def test_future_date_rejected(db: Session, org: Organization, employee: Employee):
    with pytest.raises(ValidationError):
        _service(db, org).create(
            employee_id=employee.id,
            day=date.today() + timedelta(days=1),
            check_in=time(9, 30),
            check_out=time(18, 30),
        )


def test_correction_requires_reason_and_stamps_the_corrector(
    db: Session, org: Organization, employee: Employee, hr_user
):
    service = _service(db, org)
    record = service.create(
        employee_id=employee.id, day=date(2024, 3, 4),
        check_in=time(9, 30), check_out=time(18, 30),
    )
    corrector = hr_user.id

    with pytest.raises(ValidationError):
        service.correct(record, {"check_out": time(17, 0)}, corrected_by=corrector)

    corrected = service.correct(
        record,
        {"check_out": time(17, 30), "correction_reason": "Left early, approved."},
        corrected_by=corrector,
    )
    assert corrected.worked_hours == Decimal("8.00")
    assert corrected.overtime_hours == Decimal("0")
    assert corrected.corrected_by == corrector
    assert corrected.corrected_at is not None
    assert corrected.correction_reason == "Left early, approved."


def test_check_in_then_check_out_flow(
    db: Session, org: Organization, employee: Employee
):
    service = _service(db, org)
    opened = service.check_in(employee, at=time(9, 0))
    assert opened.status == AttendanceStatus.MISSING_CHECKOUT

    closed = service.check_out(employee, at=time(18, 0))
    assert closed.id == opened.id
    assert closed.worked_hours == Decimal("9.00")

    # A second check-out has nothing left to close.
    with pytest.raises(ValidationError):
        service.check_out(employee, at=time(19, 0))


def test_check_out_without_check_in_is_not_found(
    db: Session, org: Organization, employee: Employee
):
    with pytest.raises(NotFoundError):
        _service(db, org).check_out(employee)


def test_other_organizations_employee_is_invisible(
    db: Session, org: Organization, employee: Employee
):
    other = Organization(name="Other", slug="other", is_active=True)
    db.add(other)
    db.commit()

    with pytest.raises(NotFoundError):
        AttendanceService(db, other.id).create(
            employee_id=employee.id, day=date(2024, 3, 4),
            check_in=time(9, 30), check_out=time(18, 30),
        )
