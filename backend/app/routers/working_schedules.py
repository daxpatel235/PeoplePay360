"""Working schedules: currently a read-only list endpoint - just enough for
the Employee form's schedule dropdown. Full CRUD for this module is a
separate, later task (see WorkingScheduleService for the calculation logic
that already exists and is exercised by payroll)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.schemas.common import Envelope
from app.schemas.hr import WorkingScheduleRead
from app.services.schedule_service import WorkingScheduleService

router = APIRouter(prefix="/working-schedules", tags=["Working Schedules"])


@router.get(
    "",
    response_model=Envelope[list[WorkingScheduleRead]],
    summary="List working schedules",
    description="Active working schedules in the organization, for assignment to an employee.",
)
def list_working_schedules(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.SCHEDULE_READ))],
):
    schedules = WorkingScheduleService(db, org_id).list()
    return Envelope(data=[WorkingScheduleRead.model_validate(s) for s in schedules])
