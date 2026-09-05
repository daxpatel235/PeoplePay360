"""Working schedule endpoints.

A schedule's weekly pattern (day, start, end, break) is the input; its
`weekly_hours` is always derived from that pattern by the service and is
never accepted from the client, so the figure shown in the list view cannot
disagree with the days in the form.

Schedules also drive attendance expected-hours and payroll working-days, so
one that is still assigned to employees or contracts cannot be deleted.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, status

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.schemas.common import Envelope
from app.schemas.hr import (
    WorkingScheduleCreate,
    WorkingScheduleRead,
    WorkingScheduleUpdate,
)
from app.services.audit_service import AuditService
from app.services.schedule_service import WorkingScheduleService

router = APIRouter(prefix="/working-schedules", tags=["Working Schedules"])


@router.get(
    "",
    response_model=Envelope[list[WorkingScheduleRead]],
    summary="List working schedules",
    description=(
        "Working schedules in the organization, each with its derived weekly "
        "hours and day pattern. Pass `active_only=false` to include inactive ones."
    ),
)
def list_working_schedules(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.SCHEDULE_READ))],
    active_only: bool = True,
):
    schedules = WorkingScheduleService(db, org_id).list(active_only=active_only)
    return Envelope(data=[WorkingScheduleRead.model_validate(s) for s in schedules])


@router.post(
    "",
    response_model=Envelope[WorkingScheduleRead],
    status_code=status.HTTP_201_CREATED,
    summary="Create a working schedule",
    description=(
        "Define the weekly pattern with `days`; total weekly hours are "
        "calculated from it automatically."
    ),
    responses={
        409: {"description": "Schedule code already in use"},
        422: {"description": "Invalid day pattern (bad times or break)"},
    },
)
def create_working_schedule(
    payload: WorkingScheduleCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SCHEDULE_CREATE))],
):
    schedule = WorkingScheduleService(db, org_id).create(
        payload.model_dump(exclude_unset=True)
    )
    AuditService(db).log(
        action="working_schedule.create",
        user=user,
        entity_type="WorkingSchedule",
        entity_id=str(schedule.id),
        new_values={
            "code": schedule.code,
            "name": schedule.name,
            "weekly_hours": str(schedule.weekly_hours),
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=WorkingScheduleRead.model_validate(schedule),
        message="Working schedule created.",
    )


@router.get(
    "/{schedule_id}",
    response_model=Envelope[WorkingScheduleRead],
    summary="Get a working schedule",
)
def get_working_schedule(
    schedule_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.SCHEDULE_READ))],
):
    schedule = WorkingScheduleService(db, org_id).get(schedule_id)
    return Envelope(data=WorkingScheduleRead.model_validate(schedule))


@router.patch(
    "/{schedule_id}",
    response_model=Envelope[WorkingScheduleRead],
    summary="Update a working schedule",
    description=(
        "Supplying `days` replaces the entire weekly pattern and recalculates "
        "weekly hours."
    ),
    responses={422: {"description": "Invalid day pattern"}},
)
def update_working_schedule(
    schedule_id: uuid.UUID,
    payload: WorkingScheduleUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SCHEDULE_UPDATE))],
):
    service = WorkingScheduleService(db, org_id)
    schedule = service.get(schedule_id)
    before = {
        "name": schedule.name,
        "weekly_hours": str(schedule.weekly_hours),
        "active": schedule.active,
    }

    schedule = service.update(schedule, payload.model_dump(exclude_unset=True))

    AuditService(db).log(
        action="working_schedule.update",
        user=user,
        entity_type="WorkingSchedule",
        entity_id=str(schedule.id),
        old_values=before,
        new_values={
            "name": schedule.name,
            "weekly_hours": str(schedule.weekly_hours),
            "active": schedule.active,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=WorkingScheduleRead.model_validate(schedule),
        message="Working schedule updated.",
    )


@router.delete(
    "/{schedule_id}",
    response_model=Envelope[dict],
    summary="Delete a working schedule",
    description="Refused while employees or contracts are still assigned to it.",
    responses={409: {"description": "Schedule is still assigned"}},
)
def delete_working_schedule(
    schedule_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SCHEDULE_DELETE))],
):
    service = WorkingScheduleService(db, org_id)
    schedule = service.get(schedule_id)
    snapshot = {"code": schedule.code, "name": schedule.name}
    service.delete(schedule)

    AuditService(db).log(
        action="working_schedule.delete",
        user=user,
        entity_type="WorkingSchedule",
        entity_id=str(schedule_id),
        old_values=snapshot,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data={"deleted": True}, message="Working schedule deleted.")
