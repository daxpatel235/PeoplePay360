"""Time off: an employee's own requests (create/list), and their manager's
approval queue (list pending/decide).

Approval routing follows the fixed role hierarchy: a request from an HR
Payroll User's linked employee record is decided by that user's assigned
manager (User.managed_by_id, set when the account is created) - never a
different manager. An org-wide approver (Admin, or an HR Manager via
LEAVE_MANAGE) can decide any request.
"""

from __future__ import annotations

import uuid
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.core.exceptions import (
    InsufficientLeaveBalanceError,
    InvalidTimeOffStateError,
    NoAllocationError,
    NotFoundError,
    OverlappingTimeOffError,
    PermissionDeniedError,
    ValidationError,
)
from app.core.permissions import P
from app.core.tenancy import scoped
from app.models.auth import User
from app.models.enums import AllocationStatus, TimeOffStatus
from app.models.hr import Employee, TimeOffAllocation, TimeOffRequest, TimeOffType
from app.services.schedule_service import WorkingScheduleService


def is_org_wide_approver(user: User) -> bool:
    """True for a top-authority approver whose reach is the whole org:
    Admin (ADMIN_MANAGE) or an HR Manager (LEAVE_MANAGE)."""
    return bool({P.ADMIN_MANAGE, P.LEAVE_MANAGE} & user.permission_codes)


class TimeOffService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    # -- lookups -------------------------------------------------------------

    def list_types(self, *, active_only: bool = True) -> list[TimeOffType]:
        stmt = scoped(select(TimeOffType), TimeOffType, self.organization_id)
        if active_only:
            stmt = stmt.where(TimeOffType.active.is_(True))
        return list(self.db.execute(stmt.order_by(TimeOffType.name)).scalars().all())

    def get_request(self, request_id: uuid.UUID) -> TimeOffRequest:
        req = self.db.get(TimeOffRequest, request_id)
        if req is None or req.employee.organization_id != self.organization_id:
            raise NotFoundError("Time off request not found.")
        return req

    def list_for_employee(self, employee_id: uuid.UUID) -> list[TimeOffRequest]:
        stmt = (
            select(TimeOffRequest)
            .where(TimeOffRequest.employee_id == employee_id)
            .order_by(TimeOffRequest.start_date.desc())
        )
        return list(self.db.execute(stmt).scalars().all())

    def list_pending_for_manager(
        self, manager_user_id: uuid.UUID, *, org_wide: bool = False
    ) -> list[TimeOffRequest]:
        """The acting user's approval queue.

        By default this is scoped to employees linked to a User the manager
        owns (User.managed_by_id) - a Payroll Manager sees only their own
        team. `org_wide` lifts that to every SUBMITTED request in the
        organization, for a top-authority approver (HR Manager); see
        `can_decide` for the matching write-side rule.
        """
        stmt = (
            select(TimeOffRequest)
            .join(Employee, TimeOffRequest.employee_id == Employee.id)
            .where(Employee.organization_id == self.organization_id)
            .where(TimeOffRequest.status == TimeOffStatus.SUBMITTED)
        )
        if not org_wide:
            stmt = stmt.join(User, Employee.user_id == User.id).where(
                User.managed_by_id == manager_user_id
            )
        stmt = stmt.order_by(TimeOffRequest.created_at.asc())
        return list(self.db.execute(stmt).scalars().all())

    def can_decide(self, request: TimeOffRequest, acting_user: User) -> bool:
        """Who may approve/refuse a given request.

        Two distinct authorities, matching the role matrix:
        - an org-wide approver (HR Manager, holding TIMEOFF_APPROVE without
          being anyone's delegated manager) may decide any request in the org;
        - otherwise the acting user must be the assigned manager of the User
          linked to the requesting employee (the delegated Payroll Manager
          path), which stays strictly team-scoped.

        Nobody may decide their own request, regardless of authority.
        """
        if request.employee.organization_id != self.organization_id:
            return False

        owner_user_id = request.employee.user_id
        if owner_user_id is not None and owner_user_id == acting_user.id:
            return False

        if is_org_wide_approver(acting_user):
            return True

        owner = self.db.get(User, owner_user_id) if owner_user_id else None
        return owner is not None and owner.managed_by_id == acting_user.id

    def approvers_for(self, request: TimeOffRequest) -> list[User]:
        """Everyone who may decide `request` - the recipients of its alert.

        Deliberately derived from `can_decide` rather than duplicating its
        rules: if the two ever disagree, someone is either notified about a
        request they cannot action, or can action one they were never told
        about. Notifying by permission alone would be wrong here, because a
        delegated Payroll Manager holds TIMEOFF_APPROVE but only over their
        own team.
        """
        candidates = (
            self.db.execute(
                select(User).where(
                    User.organization_id == self.organization_id,
                    User.is_active.is_(True),
                )
            )
            .scalars()
            .all()
        )
        return [
            u
            for u in candidates
            if P.TIMEOFF_APPROVE in u.permission_codes and self.can_decide(request, u)
        ]

    # -- create ----------------------------------------------------------------

    def create_request(
        self,
        employee: Employee,
        time_off_type_id: uuid.UUID,
        start_date: date,
        end_date: date,
        reason: str | None,
    ) -> TimeOffRequest:
        off_type = self.db.get(TimeOffType, time_off_type_id)
        if off_type is None or off_type.organization_id != self.organization_id:
            raise NotFoundError("Time off type not found.")

        overlap_stmt = (
            select(TimeOffRequest)
            .where(TimeOffRequest.employee_id == employee.id)
            .where(TimeOffRequest.status.in_((TimeOffStatus.SUBMITTED, TimeOffStatus.APPROVED)))
            .where(TimeOffRequest.start_date <= end_date)
            .where(TimeOffRequest.end_date >= start_date)
        )
        if self.db.execute(overlap_stmt).scalars().first() is not None:
            raise OverlappingTimeOffError()

        schedule_service = WorkingScheduleService(self.db, self.organization_id)
        schedule = (
            schedule_service.get(employee.working_schedule_id)
            if employee.working_schedule_id
            else None
        )
        if off_type.unit == "DAYS":
            duration = WorkingScheduleService.working_days_in_period(
                schedule, start_date, end_date
            )
            if duration <= 0:
                duration = Decimal((end_date - start_date).days + 1)
        else:
            # Hour-based leave is summed from the employee's actual scheduled
            # hours per day, not a flat assumption: a 6-hour Friday must not
            # cost the same balance as an 8-hour Monday, and non-working days
            # inside the range cost nothing.
            duration = Decimal("0")
            current = start_date
            while current <= end_date:
                duration += WorkingScheduleService.expected_hours_for_date(
                    schedule, current
                )
                current += timedelta(days=1)
            if duration <= 0:
                raise ValidationError(
                    "The selected dates contain no scheduled working hours."
                )

        allocation: TimeOffAllocation | None = None
        if off_type.requires_allocation:
            alloc_stmt = (
                select(TimeOffAllocation)
                .where(TimeOffAllocation.employee_id == employee.id)
                .where(TimeOffAllocation.time_off_type_id == off_type.id)
                .where(TimeOffAllocation.status == AllocationStatus.CONFIRMED)
                .where(TimeOffAllocation.validity_start <= start_date)
                .where(
                    (TimeOffAllocation.validity_end.is_(None))
                    | (TimeOffAllocation.validity_end >= end_date)
                )
            )
            allocation = self.db.execute(alloc_stmt).scalars().first()
            if allocation is None:
                raise NoAllocationError()
            if not off_type.allow_negative_balance and allocation.remaining_amount < duration:
                raise InsufficientLeaveBalanceError()

        request = TimeOffRequest(
            employee_id=employee.id,
            time_off_type_id=off_type.id,
            allocation_id=allocation.id if allocation else None,
            start_date=start_date,
            end_date=end_date,
            duration=duration,
            reason=reason,
            status=(
                TimeOffStatus.SUBMITTED if off_type.requires_approval else TimeOffStatus.APPROVED
            ),
        )
        self.db.add(request)
        self.db.flush()
        return request

    # -- decide ------------------------------------------------------------

    def decide(
        self,
        request: TimeOffRequest,
        *,
        approved: bool,
        acting_user: User,
        rejection_reason: str | None,
    ) -> TimeOffRequest:
        if request.status != TimeOffStatus.SUBMITTED:
            raise InvalidTimeOffStateError(
                "Only a submitted request can be approved or refused."
            )

        if not self.can_decide(request, acting_user):
            raise PermissionDeniedError(
                "You are not authorized to decide this employee's time off."
            )

        if not approved and not rejection_reason:
            raise ValidationError("A reason is required when refusing a request.")

        request.status = TimeOffStatus.APPROVED if approved else TimeOffStatus.REFUSED
        request.approved_by = acting_user.id
        request.approved_at = utcnow()
        if not approved:
            request.rejection_reason = rejection_reason
        elif request.allocation_id:
            allocation = self.db.get(TimeOffAllocation, request.allocation_id)
            if allocation is not None:
                allocation.taken_amount = Decimal(allocation.taken_amount) + Decimal(
                    request.duration
                )

        self.db.flush()
        return request
