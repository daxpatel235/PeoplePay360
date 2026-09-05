"""Attendance endpoints: the HR-facing list/form and manual corrections.

Self-service check-in/check-out for the logged-in employee lives on
/me/attendance (see app.routers.me) so that an employee needs no
org-wide attendance permission to record their own day.

Every correction here is audited: attendance feeds payroll worked-days, so
who changed a record and why must stay reconstructable.
"""

from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import (
    CurrentOrgId,
    DbSession,
    require_permission,
)
from app.core.permissions import P
from app.schemas.common import Envelope, Page
from app.schemas.hr import AttendanceCreate, AttendanceRead, AttendanceUpdate
from app.services.attendance_service import AttendanceService
from app.services.audit_service import AuditService

router = APIRouter(prefix="/attendance", tags=["Attendance"])


@router.get(
    "",
    response_model=Envelope[Page[AttendanceRead]],
    summary="List attendance records",
    description=(
        "Paginated attendance with filtering by `employee_id`, `date_from`, "
        "`date_to` and `status` - the source for both the global Attendance "
        "list and the filtered view opened from an Employee form."
    ),
)
def list_attendance(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.ATTENDANCE_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    employee_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    status_filter: str | None = Query(None, alias="status"),
):
    items, total = AttendanceService(db, org_id).list(
        page=page,
        page_size=page_size,
        employee_id=employee_id,
        date_from=date_from,
        date_to=date_to,
        status=status_filter,
    )
    return Envelope(
        data=Page.build(
            [AttendanceRead.model_validate(a) for a in items], total, page, page_size
        )
    )


@router.post(
    "",
    response_model=Envelope[AttendanceRead],
    status_code=status.HTTP_201_CREATED,
    summary="Record an attendance entry",
    description=(
        "Creates an attendance entry for any employee. Worked, expected and "
        "overtime hours are derived from the times and the employee's working "
        "schedule - values sent by the client are ignored."
    ),
    responses={409: {"description": "An entry already exists for that employee and date"}},
)
def create_attendance(
    payload: AttendanceCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.ATTENDANCE_CREATE))],
):
    record = AttendanceService(db, org_id).create(
        employee_id=payload.employee_id,
        day=payload.date,
        check_in=payload.check_in,
        check_out=payload.check_out,
        status=payload.status,
    )
    AuditService(db).log(
        action="attendance.create",
        user=user,
        entity_type="Attendance",
        entity_id=str(record.id),
        new_values={
            "employee_id": str(record.employee_id),
            "date": record.date.isoformat(),
            "worked_hours": str(record.worked_hours),
            "status": record.status,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=AttendanceRead.model_validate(record), message="Attendance recorded."
    )


@router.get(
    "/{attendance_id}",
    response_model=Envelope[AttendanceRead],
    summary="Get an attendance record",
)
def get_attendance(
    attendance_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.ATTENDANCE_READ))],
):
    record = AttendanceService(db, org_id).get(attendance_id)
    return Envelope(data=AttendanceRead.model_validate(record))


@router.patch(
    "/{attendance_id}",
    response_model=Envelope[AttendanceRead],
    summary="Correct an attendance record",
    description=(
        "Applies a manual correction. A `correction_reason` is mandatory and "
        "the record is stamped with the correcting user and timestamp, so an "
        "edit to an already-paid period is never silent."
    ),
    responses={422: {"description": "Missing correction reason or invalid times"}},
)
def correct_attendance(
    attendance_id: uuid.UUID,
    payload: AttendanceUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.ATTENDANCE_UPDATE))],
):
    service = AttendanceService(db, org_id)
    record = service.get(attendance_id)
    before = {
        "check_in": str(record.check_in) if record.check_in else None,
        "check_out": str(record.check_out) if record.check_out else None,
        "worked_hours": str(record.worked_hours),
        "status": record.status,
    }

    record = service.correct(
        record, payload.model_dump(exclude_unset=True), corrected_by=user.id
    )

    AuditService(db).log(
        action="attendance.correct",
        user=user,
        entity_type="Attendance",
        entity_id=str(record.id),
        old_values=before,
        new_values={
            "check_in": str(record.check_in) if record.check_in else None,
            "check_out": str(record.check_out) if record.check_out else None,
            "worked_hours": str(record.worked_hours),
            "status": record.status,
            "correction_reason": record.correction_reason,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=AttendanceRead.model_validate(record), message="Attendance corrected."
    )


@router.delete(
    "/{attendance_id}",
    response_model=Envelope[dict],
    summary="Delete an attendance record",
)
def delete_attendance(
    attendance_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.ATTENDANCE_DELETE))],
):
    service = AttendanceService(db, org_id)
    record = service.get(attendance_id)
    snapshot = {
        "employee_id": str(record.employee_id),
        "date": record.date.isoformat(),
        "worked_hours": str(record.worked_hours),
    }
    service.delete(record)

    AuditService(db).log(
        action="attendance.delete",
        user=user,
        entity_type="Attendance",
        entity_id=str(attendance_id),
        old_values=snapshot,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data={"deleted": True}, message="Attendance record deleted.")
