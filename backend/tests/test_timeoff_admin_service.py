"""Time off configuration: leave types and the allocation ledger."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, ValidationError
from app.models.auth import Organization
from app.models.enums import AllocationStatus, TimeOffUnit
from app.models.hr import Employee, TimeOffType
from app.services.timeoff_admin_service import TimeOffAdminService


def _allocation(employee: Employee, off_type: TimeOffType, **overrides) -> dict:
    data = {
        "employee_id": employee.id,
        "time_off_type_id": off_type.id,
        "allocated_amount": Decimal("12"),
        "validity_start": date(2025, 1, 1),
        "validity_end": date(2025, 12, 31),
    }
    data.update(overrides)
    return data


def test_create_type_normalises_code(db: Session, org: Organization):
    off_type = TimeOffAdminService(db, org.id).create_type(
        {"name": "Sick Leave", "code": "sick", "unit": str(TimeOffUnit.DAYS)}
    )
    assert off_type.code == "SICK"


def test_duplicate_type_code_rejected(db: Session, org: Organization, paid_leave_type):
    with pytest.raises(ConflictError):
        TimeOffAdminService(db, org.id).create_type({"name": "Dup", "code": "pto"})


def test_granting_an_allocation_records_the_grantor(
    db: Session, org: Organization, employee: Employee, paid_leave_type, hr_user
):
    allocation = TimeOffAdminService(db, org.id).create_allocation(
        _allocation(employee, paid_leave_type), approved_by=hr_user.id
    )
    assert allocation.status == AllocationStatus.CONFIRMED
    assert allocation.approved_by == hr_user.id
    assert allocation.approved_at is not None
    assert allocation.remaining_amount == Decimal("12")


def test_allocation_cannot_be_cut_below_what_is_taken(
    db: Session, org: Organization, employee: Employee, paid_leave_type, hr_user
):
    service = TimeOffAdminService(db, org.id)
    allocation = service.create_allocation(
        _allocation(employee, paid_leave_type), approved_by=hr_user.id
    )
    allocation.taken_amount = Decimal("5")
    db.flush()

    with pytest.raises(ValidationError):
        service.update_allocation(allocation, {"allocated_amount": Decimal("3")})

    # Reducing to exactly what is taken is still allowed.
    updated = service.update_allocation(allocation, {"allocated_amount": Decimal("5")})
    assert updated.remaining_amount == Decimal("0")


def test_drawn_down_allocation_cannot_be_cancelled(
    db: Session, org: Organization, employee: Employee, paid_leave_type, hr_user
):
    service = TimeOffAdminService(db, org.id)
    allocation = service.create_allocation(
        _allocation(employee, paid_leave_type), approved_by=hr_user.id
    )
    allocation.taken_amount = Decimal("2")
    db.flush()

    with pytest.raises(ConflictError) as exc:
        service.cancel_allocation(allocation)
    assert exc.value.code == "ALLOCATION_IN_USE"

    # The row survives - an employee's approved-leave history must never
    # point at a balance that vanished.
    _, total = service.list_allocations(employee_id=employee.id)
    assert total == 1


def test_unused_allocation_can_be_cancelled_and_reinstated(
    db: Session, org: Organization, employee: Employee, paid_leave_type, hr_user
):
    """Cancelling withdraws the balance without removing the record, and it
    can be put back - there is no allocation DELETE."""
    service = TimeOffAdminService(db, org.id)
    allocation = service.create_allocation(
        _allocation(employee, paid_leave_type), approved_by=hr_user.id
    )
    service.cancel_allocation(allocation)
    db.commit()

    assert allocation.status == str(AllocationStatus.CANCELLED)
    _, total = service.list_allocations(employee_id=employee.id)
    assert total == 1  # still there, just cancelled

    service.reinstate_allocation(allocation)
    db.commit()
    assert allocation.status == str(AllocationStatus.CONFIRMED)


def test_validity_end_before_start_rejected(
    db: Session, org: Organization, employee: Employee, paid_leave_type, hr_user
):
    with pytest.raises(ValidationError):
        TimeOffAdminService(db, org.id).create_allocation(
            _allocation(
                employee, paid_leave_type,
                validity_start=date(2025, 6, 1), validity_end=date(2025, 1, 1),
            ),
            approved_by=hr_user.id,
        )


def test_allocations_are_scoped_to_the_organization(
    db: Session, org: Organization, employee: Employee, paid_leave_type, hr_user
):
    TimeOffAdminService(db, org.id).create_allocation(
        _allocation(employee, paid_leave_type), approved_by=hr_user.id
    )

    other = Organization(name="Other", slug="other-co", is_active=True)
    db.add(other)
    db.commit()

    _, total = TimeOffAdminService(db, other.id).list_allocations()
    assert total == 0
