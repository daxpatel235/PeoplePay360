"""Time off: an employee's own requests (create/list), and their manager's
approval queue (list pending/decide).

Approval routing follows the same hierarchy as Roles & Access: a request
from an HR Payroll User's linked employee record is decided by that user's
assigned HR Payroll Manager (User.managed_by_id) - never a different
manager, and never the HR Manager directly (mirrors
UserManagementService's strict, non-overlapping split).
"""

from __future__ import annotations

import uuid
from datetime import date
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
from app.core.tenancy import scoped
from app.models.auth import User
from app.models.enums import AllocationStatus, TimeOffStatus
from app.models.hr import Employee, TimeOffAllocation, TimeOffRequest, TimeOffType
from app.services.schedule_service import WorkingScheduleService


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

    def list_pending_for_manager(self, manager_user_id: uuid.UUID) -> list[TimeOffRequest]:
        """Every SUBMITTED request from an employee linked to a User this
        manager owns (User.managed_by_id == manager_user_id) - the manager's
        approval queue."""
        stmt = (
            select(TimeOffRequest)
            .join(Employee, TimeOffRequest.employee_id == Employee.id)
            .join(User, Employee.user_id == User.id)
            .where(User.managed_by_id == manager_user_id)
            .where(TimeOffRequest.status == TimeOffStatus.SUBMITTED)
            .order_by(TimeOffRequest.created_at.asc())
        )
        return list(self.db.execute(stmt).scalars().all())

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
            duration = Decimal((end_date - start_date).days + 1) * Decimal("8")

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

        owner_user_id = request.employee.user_id
        owner = self.db.get(User, owner_user_id) if owner_user_id else None
        if owner is None or owner.managed_by_id != acting_user.id:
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
