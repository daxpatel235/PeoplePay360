"""Regression tests for the correctness fixes.

Each test here pins behaviour that was previously wrong:
- hour-based leave used a hardcoded 8-hour day instead of the schedule;
- an org-wide approver (HR Manager) could not decide any request;
- mark_paid reported only the first employee missing bank details.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.core.exceptions import (
    MissingBankDetailsError,
    PermissionDeniedError,
)
from app.core.permissions import P
from app.models.auth import Organization, Permission, Role, User
from app.models.enums import (
    AllocationStatus,
    EmployeeStatus,
    EmployeeType,
    PayrunStatus,
    PayslipStatus,
    TimeOffStatus,
    TimeOffUnit,
)
from app.models.hr import Employee, TimeOffAllocation, TimeOffRequest, TimeOffType
from app.models.payroll import Payrun, Payslip
from app.services.payrun_service import PayrunService
from app.services.timeoff_service import TimeOffService


# --------------------------------------------------------------------------
# Hour-based leave uses the real schedule (was: hardcoded 8h/day)
# --------------------------------------------------------------------------


def test_hourly_leave_duration_comes_from_the_working_schedule(
    db: Session, org: Organization, employee: Employee, schedule
):
    """The schedule is Mon-Fri 8h/day. A Mon-Fri request is 40h, and the
    weekend contributes nothing - not 7 days x 8h."""
    hourly_type = TimeOffType(
        organization_id=org.id,
        name="Comp Off", code="COMP", unit=str(TimeOffUnit.HOURS),
        requires_allocation=False, requires_approval=True, active=True,
    )
    db.add(hourly_type)
    db.commit()

    request = TimeOffService(db, org.id).create_request(
        employee,
        hourly_type.id,
        date(2024, 3, 4),   # Monday
        date(2024, 3, 10),  # Sunday
        "Accrued time off",
    )
    assert request.duration == Decimal("40.00")


def test_hourly_leave_over_a_weekend_only_is_rejected(
    db: Session, org: Organization, employee: Employee, schedule
):
    hourly_type = TimeOffType(
        organization_id=org.id,
        name="Comp Off", code="COMP", unit=str(TimeOffUnit.HOURS),
        requires_allocation=False, requires_approval=True, active=True,
    )
    db.add(hourly_type)
    db.commit()

    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        TimeOffService(db, org.id).create_request(
            employee, hourly_type.id,
            date(2024, 3, 9), date(2024, 3, 10),  # Sat-Sun
            None,
        )


# --------------------------------------------------------------------------
# Approval authority
# --------------------------------------------------------------------------


def _submitted_request(
    db: Session, org: Organization, employee: Employee, off_type: TimeOffType
) -> TimeOffRequest:
    allocation = TimeOffAllocation(
        employee_id=employee.id,
        time_off_type_id=off_type.id,
        allocated_amount=Decimal("10"),
        validity_start=date(2024, 1, 1),
        validity_end=date(2026, 12, 31),
        status=str(AllocationStatus.CONFIRMED),
    )
    db.add(allocation)
    db.flush()

    request = TimeOffRequest(
        employee_id=employee.id,
        time_off_type_id=off_type.id,
        allocation_id=allocation.id,
        start_date=date(2025, 3, 4),
        end_date=date(2025, 3, 5),
        duration=Decimal("2"),
        status=str(TimeOffStatus.SUBMITTED),
    )
    db.add(request)
    db.commit()
    return request


def _grant(db: Session, user: User, permission: str) -> None:
    """Give the user a role carrying `permission`. With per-user overrides
    gone, authority comes only from role membership - so this stands the
    user up as an org-wide approver by attaching a role that holds the
    permission (e.g. LEAVE_MANAGE for an HR Manager)."""
    perm = db.query(Permission).filter_by(code=permission).one_or_none()
    if perm is None:
        perm = Permission(code=permission, description=permission)
        db.add(perm)
        db.flush()
    role = Role(name=f"test-role-{permission}", description="test")
    role.permissions = [perm]
    db.add(role)
    db.flush()
    user.roles = [role]
    db.commit()
    db.refresh(user)


def test_org_wide_approver_can_decide_any_request(
    db: Session, org: Organization, employee: Employee, paid_leave_type, hr_user
):
    """Previously this raised PermissionDenied unless the approver happened to
    be the requester's managed_by - locking HR Managers out entirely."""
    employee_user = User(
        organization_id=org.id, email="emp@example.com",
        hashed_password="x", full_name="Emp", is_active=True,
    )
    db.add(employee_user)
    db.commit()
    employee.user_id = employee_user.id
    db.commit()

    _grant(db, hr_user, P.LEAVE_MANAGE)
    request = _submitted_request(db, org, employee, paid_leave_type)

    decided = TimeOffService(db, org.id).decide(
        request, approved=True, acting_user=hr_user, rejection_reason=None
    )
    assert decided.status == TimeOffStatus.APPROVED
    assert decided.approved_by == hr_user.id

    allocation = db.get(TimeOffAllocation, request.allocation_id)
    assert allocation.taken_amount == Decimal("2")


def test_unrelated_manager_still_cannot_decide(
    db: Session, org: Organization, employee: Employee, paid_leave_type
):
    """A non-org-wide user who is not the requester's manager stays blocked."""
    employee_user = User(
        organization_id=org.id, email="emp@example.com",
        hashed_password="x", full_name="Emp", is_active=True,
    )
    stranger = User(
        organization_id=org.id, email="stranger@example.com",
        hashed_password="x", full_name="Stranger", is_active=True,
    )
    db.add_all([employee_user, stranger])
    db.commit()
    employee.user_id = employee_user.id
    db.commit()

    request = _submitted_request(db, org, employee, paid_leave_type)

    with pytest.raises(PermissionDeniedError):
        TimeOffService(db, org.id).decide(
            request, approved=True, acting_user=stranger, rejection_reason=None
        )


def test_nobody_may_approve_their_own_request(
    db: Session, org: Organization, employee: Employee, paid_leave_type, hr_user
):
    """Even an org-wide approver cannot self-approve."""
    hr_user.employee = employee
    employee.user_id = hr_user.id
    db.commit()
    _grant(db, hr_user, P.LEAVE_MANAGE)

    request = _submitted_request(db, org, employee, paid_leave_type)

    with pytest.raises(PermissionDeniedError):
        TimeOffService(db, org.id).decide(
            request, approved=True, acting_user=hr_user, rejection_reason=None
        )


# --------------------------------------------------------------------------
# mark_paid reports every employee missing bank details
# --------------------------------------------------------------------------


def test_mark_paid_reports_all_missing_bank_details_at_once(
    db: Session, org: Organization, structure, schedule
):
    """Previously the loop raised on the first offender, so an officer fixing
    a batch discovered them one re-run at a time."""
    employees = []
    for index in range(3):
        e = Employee(
            organization_id=org.id,
            employee_code=f"EMP-100{index}",
            first_name="No", last_name=f"Bank{index}",
            email=f"nobank{index}@example.com",
            hire_date=date(2024, 1, 1),
            department="Ops", job_position="Clerk",
            employee_type=str(EmployeeType.FULL_TIME),
            status=str(EmployeeStatus.ACTIVE),
            working_schedule_id=schedule.id,
            # Deliberately no bank details on two of the three.
            bank_account_number="HDFC1" if index == 0 else None,
            bank_identifier="HDFC0001245" if index == 0 else None,
        )
        db.add(e)
        employees.append(e)
    db.commit()

    payrun = Payrun(
        organization_id=org.id,
        name="March", reference="PR-202503-001",
        salary_structure_id=structure.id,
        period_start=date(2025, 3, 1), period_end=date(2025, 3, 31),
        status=str(PayrunStatus.VALIDATED),
    )
    db.add(payrun)
    db.flush()

    for index, e in enumerate(employees):
        db.add(
            Payslip(
                organization_id=org.id,
                reference=f"PS-2025-03-{index}",
                employee_id=e.id,
                payrun_id=payrun.id,
                period_start=date(2025, 3, 1), period_end=date(2025, 3, 31),
                net_salary=Decimal("40000"),
                status=str(PayslipStatus.VALIDATED),
            )
        )
    db.commit()

    with pytest.raises(MissingBankDetailsError) as exc:
        PayrunService(db, org.id).mark_paid(
            payrun, paid_by=None, payment_date=None,
            payment_method="BANK_TRANSFER", transaction_reference=None,
        )

    offenders = exc.value.details["employees"]
    assert len(offenders) == 2
    assert {o["employee_code"] for o in offenders} == {"EMP-1001", "EMP-1002"}

    # Nothing was written: the payrun is untouched and no payslip flipped.
    db.rollback()
    assert payrun.status == PayrunStatus.VALIDATED
    assert all(s.status == PayslipStatus.VALIDATED for s in payrun.payslips)
