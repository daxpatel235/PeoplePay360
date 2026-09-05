"""Time Off configuration: leave types and employee allocations.

Sits alongside app.routers.timeoff (the approval queue) under the same
/time-off navigation area, but covers the HR-configuration half: defining
leave policy and granting the balances that approved requests draw down.

Granting or changing a balance directly changes what leave an employee can
take, so every write here is audited, and the employee is notified in-app
when a new balance lands.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.schemas.common import Envelope, Page
from app.schemas.hr import (
    TimeOffAllocationCreate,
    TimeOffAllocationRead,
    TimeOffAllocationUpdate,
    TimeOffTypeCreate,
    TimeOffTypeRead,
    TimeOffTypeUpdate,
)
from app.services.audit_service import AuditService
from app.services.mail_service import MailService, time_off_allocation_mail
from app.services.timeoff_admin_service import TimeOffAdminService

router = APIRouter(prefix="/time-off", tags=["Time Off Configuration"])


# --------------------------------------------------------------------------
# Types
# --------------------------------------------------------------------------


@router.get(
    "/types",
    response_model=Envelope[list[TimeOffTypeRead]],
    summary="List time off types",
)
def list_time_off_types(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.TIMEOFF_READ))],
    active_only: bool = False,
):
    types = TimeOffAdminService(db, org_id).list_types(active_only=active_only)
    return Envelope(data=[TimeOffTypeRead.model_validate(t) for t in types])


@router.post(
    "/types",
    response_model=Envelope[TimeOffTypeRead],
    status_code=status.HTTP_201_CREATED,
    summary="Create a time off type",
    description=(
        "Defines leave policy: unit (days/hours), whether an allocation is "
        "required before requesting, whether approval is needed, and whether "
        "the leave is paid and feeds payroll."
    ),
    responses={409: {"description": "Type code already in use"}},
)
def create_time_off_type(
    payload: TimeOffTypeCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_CREATE))],
):
    off_type = TimeOffAdminService(db, org_id).create_type(
        payload.model_dump(exclude_unset=True)
    )
    AuditService(db).log(
        action="timeoff_type.create",
        user=user,
        entity_type="TimeOffType",
        entity_id=str(off_type.id),
        new_values={
            "code": off_type.code,
            "name": off_type.name,
            "unit": off_type.unit,
            "requires_allocation": off_type.requires_allocation,
            "is_paid": off_type.is_paid,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=TimeOffTypeRead.model_validate(off_type), message="Time off type created."
    )


@router.patch(
    "/types/{type_id}",
    response_model=Envelope[TimeOffTypeRead],
    summary="Update a time off type",
)
def update_time_off_type(
    type_id: uuid.UUID,
    payload: TimeOffTypeUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_UPDATE))],
):
    service = TimeOffAdminService(db, org_id)
    off_type = service.get_type(type_id)
    before = {
        "name": off_type.name,
        "is_paid": off_type.is_paid,
        "requires_allocation": off_type.requires_allocation,
        "active": off_type.active,
    }

    off_type = service.update_type(off_type, payload.model_dump(exclude_unset=True))

    AuditService(db).log(
        action="timeoff_type.update",
        user=user,
        entity_type="TimeOffType",
        entity_id=str(off_type.id),
        old_values=before,
        new_values={
            "name": off_type.name,
            "is_paid": off_type.is_paid,
            "requires_allocation": off_type.requires_allocation,
            "active": off_type.active,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=TimeOffTypeRead.model_validate(off_type), message="Time off type updated."
    )


@router.delete(
    "/types/{type_id}",
    response_model=Envelope[dict],
    summary="Delete a time off type",
    description="Refused once requests exist against the type.",
    responses={409: {"description": "Type is in use"}},
)
def delete_time_off_type(
    type_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_DELETE))],
):
    service = TimeOffAdminService(db, org_id)
    off_type = service.get_type(type_id)
    snapshot = {"code": off_type.code, "name": off_type.name}
    service.delete_type(off_type)

    AuditService(db).log(
        action="timeoff_type.delete",
        user=user,
        entity_type="TimeOffType",
        entity_id=str(type_id),
        old_values=snapshot,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data={"deleted": True}, message="Time off type deleted.")


# --------------------------------------------------------------------------
# Allocations
# --------------------------------------------------------------------------


@router.get(
    "/allocations",
    response_model=Envelope[Page[TimeOffAllocationRead]],
    summary="List time off allocations",
    description=(
        "Employee leave balances, showing allocated, taken and remaining "
        "amounts plus the validity window."
    ),
)
def list_allocations(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.TIMEOFF_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    employee_id: uuid.UUID | None = None,
    time_off_type_id: uuid.UUID | None = None,
    status_filter: str | None = Query(None, alias="status"),
):
    items, total = TimeOffAdminService(db, org_id).list_allocations(
        page=page,
        page_size=page_size,
        employee_id=employee_id,
        time_off_type_id=time_off_type_id,
        status=status_filter,
    )
    return Envelope(
        data=Page.build(
            [TimeOffAllocationRead.model_validate(a) for a in items],
            total,
            page,
            page_size,
        )
    )


@router.post(
    "/allocations",
    response_model=Envelope[TimeOffAllocationRead],
    status_code=status.HTTP_201_CREATED,
    summary="Grant a time off allocation",
    description=(
        "Grants an employee a leave balance. Approved requests for types that "
        "require an allocation draw down from here."
    ),
)
def create_allocation(
    payload: TimeOffAllocationCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_CREATE))],
):
    service = TimeOffAdminService(db, org_id)
    allocation = service.create_allocation(
        payload.model_dump(exclude_unset=True), approved_by=user.id
    )

    # Let the employee see the new balance in their own workspace.
    employee = allocation.employee
    if employee.user_id:
        subject, body = time_off_allocation_mail(
            employee_full_name=employee.full_name,
            time_off_type_name=allocation.time_off_type.name,
            allocated_amount=str(allocation.allocated_amount),
            unit=allocation.time_off_type.unit,
            validity_start=allocation.validity_start.isoformat(),
            validity_end=(
                allocation.validity_end.isoformat() if allocation.validity_end else None
            ),
            granted_by_name=user.full_name,
        )
        MailService(db, org_id).send(
            recipient_user_id=employee.user_id,
            sender_name=user.full_name,
            category="TIME_OFF_ALLOCATION",
            subject=subject,
            body=body,
            related_entity_type="TimeOffAllocation",
            related_entity_id=str(allocation.id),
        )

    AuditService(db).log(
        action="timeoff_allocation.create",
        user=user,
        entity_type="TimeOffAllocation",
        entity_id=str(allocation.id),
        new_values={
            "employee_id": str(allocation.employee_id),
            "time_off_type_id": str(allocation.time_off_type_id),
            "allocated_amount": str(allocation.allocated_amount),
            "validity_start": allocation.validity_start.isoformat(),
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=TimeOffAllocationRead.model_validate(allocation),
        message="Allocation granted.",
    )


@router.patch(
    "/allocations/{allocation_id}",
    response_model=Envelope[TimeOffAllocationRead],
    summary="Update an allocation",
    description=(
        "The granted amount and validity window are editable; the taken "
        "amount is not, since it moves only through leave approval."
    ),
    responses={422: {"description": "Amount is below what has already been taken"}},
)
def update_allocation(
    allocation_id: uuid.UUID,
    payload: TimeOffAllocationUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_UPDATE))],
):
    service = TimeOffAdminService(db, org_id)
    allocation = service.get_allocation(allocation_id)
    before = {
        "allocated_amount": str(allocation.allocated_amount),
        "taken_amount": str(allocation.taken_amount),
        "status": allocation.status,
    }

    allocation = service.update_allocation(
        allocation, payload.model_dump(exclude_unset=True)
    )

    AuditService(db).log(
        action="timeoff_allocation.update",
        user=user,
        entity_type="TimeOffAllocation",
        entity_id=str(allocation.id),
        old_values=before,
        new_values={
            "allocated_amount": str(allocation.allocated_amount),
            "status": allocation.status,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=TimeOffAllocationRead.model_validate(allocation),
        message="Allocation updated.",
    )


@router.delete(
    "/allocations/{allocation_id}",
    response_model=Envelope[dict],
    summary="Delete an allocation",
    description="Refused once leave has been taken against it.",
    responses={409: {"description": "Allocation has been drawn down"}},
)
def delete_allocation(
    allocation_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_DELETE))],
):
    service = TimeOffAdminService(db, org_id)
    allocation = service.get_allocation(allocation_id)
    snapshot = {
        "employee_id": str(allocation.employee_id),
        "allocated_amount": str(allocation.allocated_amount),
    }
    service.delete_allocation(allocation)

    AuditService(db).log(
        action="timeoff_allocation.delete",
        user=user,
        entity_type="TimeOffAllocation",
        entity_id=str(allocation_id),
        old_values=snapshot,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data={"deleted": True}, message="Allocation deleted.")
