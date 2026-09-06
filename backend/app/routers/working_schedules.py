"""Working schedule endpoints.

A schedule's weekly pattern (day, start, end, break) is the input; its
`weekly_hours` is always derived from that pattern by the service and is
never accepted from the client, so the figure shown in the list view cannot
disagree with the days in the form.

Schedules also drive attendance expected-hours and payroll working-days, so
they are never deleted: one still assigned to employees or contracts cannot
even be archived. Deactivate it instead to stop it being offered for new
assignments while current ones carry on unchanged.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.schemas.common import Envelope
from app.schemas.hr import (
    ArchiveRequest,
    DuplicateRequest,
    SetActiveRequest,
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
        "hours and day pattern. Pass `active_only=false` to include inactive "
        "ones, or `archived=true` for the Archived tab - archived schedules "
        "are hidden here by default but are never deleted."
    ),
)
def list_working_schedules(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.SCHEDULE_READ))],
    active_only: bool = True,
    archived: bool = Query(False, description="Show archived schedules instead."),
):
    schedules = WorkingScheduleService(db, org_id).list(
        active_only=active_only, archived=archived
    )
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


# ---------------------------------------------------------------------------
# Lifecycle actions - this API has no schedule DELETE. A schedule defines how
# attendance and payroll are measured, so it is archived or deactivated
# rather than destroyed.
# ---------------------------------------------------------------------------


@router.post(
    "/{schedule_id}/archive",
    response_model=Envelope[WorkingScheduleRead],
    summary="Archive a working schedule (reversible)",
    description=(
        "Hides a schedule from the workspace. Refused while employees or "
        "contracts are still assigned to it - reassign them first, or just "
        "deactivate the schedule to stop it being offered for new "
        "assignments while leaving current ones untouched."
    ),
    responses={409: {"description": "Schedule is still assigned"}},
)
def archive_working_schedule(
    schedule_id: uuid.UUID,
    payload: ArchiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SCHEDULE_DELETE))],
):
    service = WorkingScheduleService(db, org_id)
    schedule = service.archive(service.get(schedule_id), actor=user, reason=payload.reason)
    AuditService(db).log(
        action="working_schedule.archive",
        user=user,
        entity_type="WorkingSchedule",
        entity_id=str(schedule_id),
        new_values={"code": schedule.code, "reason": payload.reason},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=WorkingScheduleRead.model_validate(schedule),
        message=f"Schedule {schedule.code} archived. Restore at any time.",
    )


@router.post(
    "/{schedule_id}/restore",
    response_model=Envelope[WorkingScheduleRead],
    summary="Restore an archived working schedule",
)
def restore_working_schedule(
    schedule_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SCHEDULE_UPDATE))],
):
    service = WorkingScheduleService(db, org_id)
    schedule = service.restore(service.get(schedule_id), actor=user)
    AuditService(db).log(
        action="working_schedule.restore",
        user=user,
        entity_type="WorkingSchedule",
        entity_id=str(schedule_id),
        new_values={"code": schedule.code},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=WorkingScheduleRead.model_validate(schedule),
        message=f"Schedule {schedule.code} restored.",
    )


@router.post(
    "/{schedule_id}/active",
    response_model=Envelope[WorkingScheduleRead],
    summary="Activate or deactivate a working schedule",
    description=(
        "Deactivating stops a schedule being offered for new assignments "
        "while everyone already on it stays exactly where they are - always "
        "available, unlike archiving."
    ),
)
def set_working_schedule_active(
    schedule_id: uuid.UUID,
    payload: SetActiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SCHEDULE_UPDATE))],
):
    service = WorkingScheduleService(db, org_id)
    schedule = service.set_active(service.get(schedule_id), payload.is_active)
    AuditService(db).log(
        action="working_schedule.active_set",
        user=user,
        entity_type="WorkingSchedule",
        entity_id=str(schedule_id),
        new_values={"active": schedule.active},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    verb = "activated" if payload.is_active else "deactivated"
    return Envelope(
        data=WorkingScheduleRead.model_validate(schedule),
        message=f"Schedule {schedule.code} {verb}.",
    )


@router.post(
    "/{schedule_id}/duplicate",
    response_model=Envelope[WorkingScheduleRead],
    status_code=status.HTTP_201_CREATED,
    summary="Duplicate a working schedule",
    description=(
        "Copies the schedule and all seven day rows under a new code - the "
        "quick way to build a variant (a 4-day week, a later start) from an "
        "existing pattern."
    ),
    responses={409: {"description": "Schedule code already in use"}},
)
def duplicate_working_schedule(
    schedule_id: uuid.UUID,
    payload: DuplicateRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SCHEDULE_CREATE))],
):
    service = WorkingScheduleService(db, org_id)
    source = service.get(schedule_id)
    clone = service.duplicate(
        source,
        code=payload.code.strip().upper(),
        name=payload.name or f"{source.name} (copy)",
    )
    AuditService(db).log(
        action="working_schedule.duplicate",
        user=user,
        entity_type="WorkingSchedule",
        entity_id=str(clone.id),
        new_values={"code": clone.code, "copied_from": source.code},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=WorkingScheduleRead.model_validate(clone),
        message=f"Schedule {clone.code} created from {source.code}.",
    )
