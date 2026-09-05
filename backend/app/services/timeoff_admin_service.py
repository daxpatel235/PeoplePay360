"""Time Off configuration: leave types and employee allocations.

Kept separate from TimeOffService (which owns the request lifecycle) because
this is the HR-configuration half: defining leave policy and granting
balances, rather than requesting and deciding leave.

Allocation balances are the ledger approved leave draws down, so
`taken_amount` is never writable from outside - it moves only when a request
is approved (see TimeOffService.decide).
"""

from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.core.tenancy import scoped
from app.models.enums import AllocationStatus, TimeOffStatus
from app.models.hr import Employee, TimeOffAllocation, TimeOffRequest, TimeOffType


class TimeOffAdminService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    # -- types ---------------------------------------------------------------

    def get_type(self, type_id: uuid.UUID) -> TimeOffType:
        off_type = self.db.get(TimeOffType, type_id)
        if off_type is None or off_type.organization_id != self.organization_id:
            raise NotFoundError("Time off type not found.")
        return off_type

    def list_types(self, *, active_only: bool = False) -> list[TimeOffType]:
        stmt = scoped(select(TimeOffType), TimeOffType, self.organization_id)
        if active_only:
            stmt = stmt.where(TimeOffType.active.is_(True))
        return list(self.db.execute(stmt.order_by(TimeOffType.name)).scalars().all())

    def create_type(self, data: dict[str, Any]) -> TimeOffType:
        code = (data.get("code") or "").strip().upper()
        if self._type_code_taken(code):
            raise ConflictError(f"Time off type code {code} is already in use.")
        data["code"] = code
        data["organization_id"] = self.organization_id

        off_type = TimeOffType(**data)
        self.db.add(off_type)
        self.db.flush()
        return off_type

    def update_type(self, off_type: TimeOffType, data: dict[str, Any]) -> TimeOffType:
        for field, value in data.items():
            setattr(off_type, field, value)
        self.db.flush()
        return off_type

    def delete_type(self, off_type: TimeOffType) -> None:
        """Refused once the type has been used.

        TimeOffRequest.time_off_type_id is ON DELETE RESTRICT, so deleting a
        used type would fail at the database; this returns an actionable
        message and points at deactivation instead.
        """
        used = self.db.execute(
            select(func.count())
            .select_from(TimeOffRequest)
            .where(TimeOffRequest.time_off_type_id == off_type.id)
        ).scalar_one()
        if used:
            raise ConflictError(
                "Time off type has requests against it and cannot be deleted. "
                "Deactivate it instead.",
                code="TIMEOFF_TYPE_IN_USE",
            )
        self.db.delete(off_type)
        self.db.flush()

    # -- allocations ---------------------------------------------------------

    def get_allocation(self, allocation_id: uuid.UUID) -> TimeOffAllocation:
        allocation = self.db.get(TimeOffAllocation, allocation_id)
        if (
            allocation is None
            or allocation.employee.organization_id != self.organization_id
        ):
            raise NotFoundError("Allocation not found.")
        return allocation

    def list_allocations(
        self,
        *,
        page: int = 1,
        page_size: int = 25,
        employee_id: uuid.UUID | None = None,
        time_off_type_id: uuid.UUID | None = None,
        status: str | None = None,
    ) -> tuple[list[TimeOffAllocation], int]:
        # TimeOffAllocation has no organization_id of its own; it is scoped
        # through its employee, so the join is what enforces tenancy here.
        stmt = (
            select(TimeOffAllocation)
            .join(Employee, TimeOffAllocation.employee_id == Employee.id)
            .where(Employee.organization_id == self.organization_id)
        )
        if employee_id:
            stmt = stmt.where(TimeOffAllocation.employee_id == employee_id)
        if time_off_type_id:
            stmt = stmt.where(TimeOffAllocation.time_off_type_id == time_off_type_id)
        if status:
            stmt = stmt.where(TimeOffAllocation.status == status)

        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()
        stmt = (
            stmt.order_by(TimeOffAllocation.validity_start.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self.db.execute(stmt).scalars().all()), total

    def create_allocation(
        self, data: dict[str, Any], *, approved_by: uuid.UUID
    ) -> TimeOffAllocation:
        employee = self._employee(data["employee_id"])
        off_type = self.get_type(data["time_off_type_id"])

        start = data.get("validity_start")
        end = data.get("validity_end")
        if start and end and end < start:
            raise ValidationError("validity_end must be on or after validity_start.")

        allocation = TimeOffAllocation(
            employee_id=employee.id,
            time_off_type_id=off_type.id,
            allocated_amount=data["allocated_amount"],
            validity_start=start,
            validity_end=end,
            notes=data.get("notes"),
            # Granting a balance is itself the approval action; recording the
            # grantor keeps the audit trail on the allocation as well as in
            # the audit log.
            status=AllocationStatus.CONFIRMED,
            approved_by=approved_by,
            approved_at=utcnow(),
        )
        self.db.add(allocation)
        self.db.flush()
        return allocation

    def update_allocation(
        self, allocation: TimeOffAllocation, data: dict[str, Any]
    ) -> TimeOffAllocation:
        """Only the grant itself is editable.

        `taken_amount` is deliberately not accepted: it is the consumed side
        of the ledger and moves only through leave approval. Reducing an
        allocation below what has already been taken is refused, since that
        would imply retroactively un-taking approved leave.
        """
        new_amount = data.get("allocated_amount")
        if new_amount is not None and Decimal(new_amount) < Decimal(
            allocation.taken_amount
        ):
            raise ValidationError(
                f"Allocated amount cannot be less than the {allocation.taken_amount} "
                "already taken."
            )

        start = data.get("validity_start", allocation.validity_start)
        end = data.get("validity_end", allocation.validity_end)
        if start and end and end < start:
            raise ValidationError("validity_end must be on or after validity_start.")

        for field, value in data.items():
            setattr(allocation, field, value)
        self.db.flush()
        return allocation

    def delete_allocation(self, allocation: TimeOffAllocation) -> None:
        """Refused once leave has been drawn from it, so an employee's
        approved-leave history can never point at a balance that vanished."""
        if Decimal(allocation.taken_amount) > 0:
            raise ConflictError(
                "Leave has already been taken against this allocation; it cannot "
                "be deleted. Cancel it instead.",
                code="ALLOCATION_IN_USE",
            )
        linked = self.db.execute(
            select(func.count())
            .select_from(TimeOffRequest)
            .where(TimeOffRequest.allocation_id == allocation.id)
            .where(TimeOffRequest.status.in_((TimeOffStatus.SUBMITTED, TimeOffStatus.APPROVED)))
        ).scalar_one()
        if linked:
            raise ConflictError(
                "Open or approved requests are linked to this allocation.",
                code="ALLOCATION_IN_USE",
            )
        self.db.delete(allocation)
        self.db.flush()

    # -- internals -----------------------------------------------------------

    def _employee(self, employee_id: uuid.UUID) -> Employee:
        employee = self.db.get(Employee, employee_id)
        if employee is None or employee.organization_id != self.organization_id:
            raise NotFoundError("Employee not found.")
        return employee

    def _type_code_taken(self, code: str) -> bool:
        stmt = scoped(select(TimeOffType), TimeOffType, self.organization_id).where(
            TimeOffType.code == code
        )
        return self.db.execute(stmt).scalars().first() is not None
