"""TimeOffService: an employee's own requests, and their manager's decision."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

import pytest

from app.core.exceptions import (
    InsufficientLeaveBalanceError,
    InvalidTimeOffStateError,
    NoAllocationError,
    OverlappingTimeOffError,
    PermissionDeniedError,
    ValidationError,
)
from app.core.security import hash_password
from app.models.auth import User
from app.models.enums import AllocationStatus, RoleName, TimeOffStatus
from app.models.hr import TimeOffAllocation
from app.services.timeoff_service import TimeOffService

TODAY = date.today()


def _make_manager(db, org, employee=None) -> User:
    u = User(
        organization_id=org.id, email="pm@test.com", full_name="Priya Manager",
        hashed_password=hash_password("x"), is_active=True,
    )
    db.add(u)
    db.flush()
    return u


def _allocate(db, employee, leave_type, amount="10"):
    alloc = TimeOffAllocation(
        employee_id=employee.id,
        time_off_type_id=leave_type.id,
        allocated_amount=Decimal(amount),
        taken_amount=Decimal("0"),
        validity_start=date(TODAY.year, 1, 1),
        validity_end=date(TODAY.year, 12, 31),
        status=str(AllocationStatus.CONFIRMED),
    )
    db.add(alloc)
    db.commit()
    return alloc


# -- create --------------------------------------------------------------


def test_create_request_with_allocation_succeeds(db, org, employee, paid_leave_type):
    _allocate(db, employee, paid_leave_type)
    service = TimeOffService(db, org.id)
    req = service.create_request(
        employee, paid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=6), "Trip"
    )
    assert req.status == TimeOffStatus.SUBMITTED
    assert req.duration > 0


def test_create_request_without_required_allocation_raises(db, org, employee, paid_leave_type):
    service = TimeOffService(db, org.id)
    with pytest.raises(NoAllocationError):
        service.create_request(
            employee, paid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=6), None
        )


def test_create_request_insufficient_balance_raises(db, org, employee, paid_leave_type):
    _allocate(db, employee, paid_leave_type, amount="1")
    service = TimeOffService(db, org.id)
    with pytest.raises(InsufficientLeaveBalanceError):
        service.create_request(
            employee, paid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=10), None
        )


def test_create_request_without_allocation_requirement_succeeds(
    db, org, employee, unpaid_leave_type
):
    service = TimeOffService(db, org.id)
    req = service.create_request(
        employee, unpaid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=5), None
    )
    assert req.status == TimeOffStatus.SUBMITTED


def test_overlapping_request_rejected(db, org, employee, unpaid_leave_type):
    service = TimeOffService(db, org.id)
    service.create_request(
        employee, unpaid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=8), None
    )
    db.commit()
    with pytest.raises(OverlappingTimeOffError):
        service.create_request(
            employee, unpaid_leave_type.id, TODAY + timedelta(days=7), TODAY + timedelta(days=9), None
        )


# -- decide ----------------------------------------------------------------


def test_manager_approves_own_users_request(db, org, employee, unpaid_leave_type):
    manager = _make_manager(db, org)
    emp_user = User(
        organization_id=org.id, email="emp2@test.com", full_name=employee.full_name,
        hashed_password=hash_password("x"), is_active=True, managed_by_id=manager.id,
    )
    db.add(emp_user)
    db.flush()
    employee.user_id = emp_user.id
    db.commit()

    service = TimeOffService(db, org.id)
    req = service.create_request(
        employee, unpaid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=5), None
    )
    db.commit()

    decided = service.decide(req, approved=True, acting_user=manager, rejection_reason=None)
    assert decided.status == TimeOffStatus.APPROVED
    assert decided.approved_by == manager.id


def test_manager_cannot_decide_another_managers_user_request(db, org, employee, unpaid_leave_type):
    manager_a = _make_manager(db, org)
    manager_b = User(
        organization_id=org.id, email="pmb@test.com", full_name="Other Manager",
        hashed_password=hash_password("x"), is_active=True,
    )
    db.add(manager_b)
    db.flush()

    emp_user = User(
        organization_id=org.id, email="emp3@test.com", full_name=employee.full_name,
        hashed_password=hash_password("x"), is_active=True, managed_by_id=manager_a.id,
    )
    db.add(emp_user)
    db.flush()
    employee.user_id = emp_user.id
    db.commit()

    service = TimeOffService(db, org.id)
    req = service.create_request(
        employee, unpaid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=5), None
    )
    db.commit()

    with pytest.raises(PermissionDeniedError):
        service.decide(req, approved=True, acting_user=manager_b, rejection_reason=None)


def test_refusing_without_reason_raises(db, org, employee, unpaid_leave_type):
    manager = _make_manager(db, org)
    emp_user = User(
        organization_id=org.id, email="emp4@test.com", full_name=employee.full_name,
        hashed_password=hash_password("x"), is_active=True, managed_by_id=manager.id,
    )
    db.add(emp_user)
    db.flush()
    employee.user_id = emp_user.id
    db.commit()

    service = TimeOffService(db, org.id)
    req = service.create_request(
        employee, unpaid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=5), None
    )
    db.commit()

    with pytest.raises(ValidationError):
        service.decide(req, approved=False, acting_user=manager, rejection_reason=None)


def test_deciding_an_already_decided_request_raises(db, org, employee, unpaid_leave_type):
    manager = _make_manager(db, org)
    emp_user = User(
        organization_id=org.id, email="emp5@test.com", full_name=employee.full_name,
        hashed_password=hash_password("x"), is_active=True, managed_by_id=manager.id,
    )
    db.add(emp_user)
    db.flush()
    employee.user_id = emp_user.id
    db.commit()

    service = TimeOffService(db, org.id)
    req = service.create_request(
        employee, unpaid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=5), None
    )
    db.commit()
    service.decide(req, approved=True, acting_user=manager, rejection_reason=None)
    db.commit()

    with pytest.raises(InvalidTimeOffStateError):
        service.decide(req, approved=True, acting_user=manager, rejection_reason=None)


def test_list_pending_for_manager_scoped_to_own_team(db, org, employee, unpaid_leave_type):
    manager = _make_manager(db, org)
    emp_user = User(
        organization_id=org.id, email="emp6@test.com", full_name=employee.full_name,
        hashed_password=hash_password("x"), is_active=True, managed_by_id=manager.id,
    )
    db.add(emp_user)
    db.flush()
    employee.user_id = emp_user.id
    db.commit()

    service = TimeOffService(db, org.id)
    service.create_request(
        employee, unpaid_leave_type.id, TODAY + timedelta(days=5), TODAY + timedelta(days=5), None
    )
    db.commit()

    pending = service.list_pending_for_manager(manager.id)
    assert len(pending) == 1
    assert pending[0].employee_id == employee.id

    other_manager = User(
        organization_id=org.id, email="other-pm@test.com", full_name="Other",
        hashed_password=hash_password("x"), is_active=True,
    )
    db.add(other_manager)
    db.commit()
    assert service.list_pending_for_manager(other_manager.id) == []
