"""Self-service ("My Workspace") screens: own profile, own payroll history,
own time off, own inbox. Everything here is scoped to the caller's own
User/Employee record - none of these endpoints accept an id for whose data
to act on, so there is no path for one user to reach another's.

Built for the self-service tier, which has no org-wide directory access of
its own - but works for any authenticated user linked to an employee record.
"""

from __future__ import annotations

import logging
import uuid
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import CurrentOrgId, CurrentUser, DbSession, require_permission
from app.core.exceptions import NotFoundError
from app.core.permissions import P
from app.models.auth import User
from app.schemas.common import Envelope, Page
from app.schemas.hr import (
    AttendanceRead,
    ContractRead,
    EmployeeRead,
    OwnProfileUpdate,
    TimeOffRequestRead,
    TimeOffTypeRead,
)
from app.schemas.me import MailRead, ManagerInfo, MyTimeOffRequestCreate
from app.services.attendance_service import AttendanceService
from app.services.audit_service import AuditService
from app.services.employee_service import EmployeeService
from app.services.mail_service import MailService, time_off_request_submitted_mail
from app.services.timeoff_service import TimeOffService

router = APIRouter(prefix="/me", tags=["My Workspace"])

logger = logging.getLogger("peoplepay360")


def _own_employee(user: User) -> Any:
    if user.employee is None:
        raise NotFoundError(
            "No employee record is linked to your account. Ask your HR "
            "Payroll Manager to link one."
        )
    return user.employee


@router.get(
    "/employee",
    response_model=Envelope[EmployeeRead],
    summary="My own employee record",
)
def get_my_employee(
    user: CurrentUser,
    _: Annotated[Any, Depends(require_permission(P.OWN_PROFILE_READ))],
):
    return Envelope(data=EmployeeRead.model_validate(_own_employee(user)))


@router.patch(
    "/employee",
    response_model=Envelope[EmployeeRead],
    summary="Update my own contact/personal details",
    description=(
        "Self-service only: phone, date of birth, gender, and address fields. "
        "Employment details (department, position, status) and bank/tax "
        "information stay HR-controlled and cannot be changed here."
    ),
)
def update_my_employee(
    payload: OwnProfileUpdate,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_PROFILE_UPDATE))],
):
    employee = _own_employee(user)
    service = EmployeeService(db, org_id)
    service.update(employee, payload.model_dump(exclude_unset=True))
    db.commit()
    return Envelope(
        data=EmployeeRead.model_validate(employee), message="Profile updated."
    )


@router.get(
    "/manager",
    response_model=Envelope[ManagerInfo | None],
    summary="My assigned HR Payroll Manager",
)
def get_my_manager(user: CurrentUser):
    if user.managed_by is None:
        return Envelope(data=None)
    manager = user.managed_by
    role = next(iter(manager.role_names), "")
    return Envelope(
        data=ManagerInfo(id=manager.id, full_name=manager.full_name, email=manager.email, role=role)
    )


@router.get(
    "/payroll-history",
    response_model=Envelope[list[dict]],
    summary="My own payslip history",
)
def get_my_payroll_history(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_PAYSLIP_READ))],
):
    employee = _own_employee(user)
    service = EmployeeService(db, org_id)
    history = service.payroll_history(employee.id)
    return Envelope(
        data=[
            {
                **row,
                "payslip_id": str(row["payslip_id"]),
                "contract_id": str(row["contract_id"]) if row["contract_id"] else None,
                "salary_structure_id": (
                    str(row["salary_structure_id"]) if row["salary_structure_id"] else None
                ),
                "period_start": row["period_start"].isoformat(),
                "period_end": row["period_end"].isoformat(),
                "gross_salary": str(row["gross_salary"]),
                "total_deductions": str(row["total_deductions"]),
                "net_salary": str(row["net_salary"]),
            }
            for row in history
        ]
    )


@router.get(
    "/overview",
    response_model=Envelope[dict],
    summary="My own 360 overview",
    description="Same shape as the HR employee overview, scoped to the caller's own record.",
)
def get_my_overview(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_PROFILE_READ))],
):
    employee = _own_employee(user)
    service = EmployeeService(db, org_id)
    overview = service.overview(employee)
    latest = overview["latest_payslip"]
    active_contract = overview["active_contract"]
    return Envelope(
        data={
            "employee": EmployeeRead.model_validate(employee).model_dump(mode="json"),
            "active_contract": (
                ContractRead.model_validate(active_contract).model_dump(mode="json")
                if active_contract
                else None
            ),
            "contracts_count": overview["contracts_count"],
            "attendance_summary": overview["attendance_summary"],
            "time_off_summary": overview["time_off_summary"],
            "allocation_summary": overview["allocation_summary"],
            "payroll_summary": overview["payroll_summary"],
            "latest_payslip": (
                {
                    "id": str(latest.id),
                    "reference": latest.reference,
                    "period_start": latest.period_start.isoformat(),
                    "period_end": latest.period_end.isoformat(),
                    "gross_salary": str(latest.gross_salary),
                    "net_salary": str(latest.net_salary),
                    "status": latest.status,
                }
                if latest
                else None
            ),
            "warnings": overview["warnings"],
        }
    )


# -- time off ----------------------------------------------------------------


@router.get(
    "/time-off-types",
    response_model=Envelope[list[TimeOffTypeRead]],
    summary="Time off types available to request",
)
def get_my_time_off_types(db: DbSession, org_id: CurrentOrgId, _: CurrentUser):
    types = TimeOffService(db, org_id).list_types()
    return Envelope(data=[TimeOffTypeRead.model_validate(t) for t in types])


@router.get(
    "/time-off",
    response_model=Envelope[list[TimeOffRequestRead]],
    summary="My own time off requests",
)
def list_my_time_off(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_TIMEOFF_READ))],
):
    employee = _own_employee(user)
    requests = TimeOffService(db, org_id).list_for_employee(employee.id)
    return Envelope(data=[TimeOffRequestRead.model_validate(r) for r in requests])


@router.post(
    "/time-off",
    response_model=Envelope[TimeOffRequestRead],
    summary="Submit a time off request",
)
def create_my_time_off(
    payload: MyTimeOffRequestCreate,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_TIMEOFF_CREATE))],
):
    employee = _own_employee(user)
    service = TimeOffService(db, org_id)
    request = service.create_request(
        employee,
        payload.time_off_type_id,
        payload.start_date,
        payload.end_date,
        payload.reason,
    )

    # Tell whoever can act on this that it is waiting. The decision direction
    # already mails the employee back (see routers/timeoff._decide); without
    # this the submission direction was silent, so a request landed in the
    # approval queue with nothing prompting anyone to open it.
    approvers = service.approvers_for(request)
    if approvers:
        subject, body = time_off_request_submitted_mail(
            employee_full_name=employee.full_name,
            time_off_type_name=request.time_off_type.name,
            start_date=request.start_date.isoformat(),
            end_date=request.end_date.isoformat(),
            duration=str(request.duration),
            reason=payload.reason,
        )
        mail_service = MailService(db, org_id)
        for approver in approvers:
            mail_service.send(
                recipient_user_id=approver.id,
                sender_name=employee.full_name,
                category="TIME_OFF_REQUEST",
                subject=subject,
                body=body,
                related_entity_type="TimeOffRequest",
                related_entity_id=str(request.id),
            )
    else:
        # Not an error - an org may simply have nobody able to approve yet -
        # but it means the request will sit unseen, so it is worth a log line.
        logger.warning(
            "Time off request %s has no eligible approver to notify.", request.id
        )

    # A leave request consumes an allocation balance once approved, so its
    # creation belongs in the audit trail alongside the decision.
    AuditService(db).log(
        action="timeoff.request",
        user=user,
        entity_type="TimeOffRequest",
        entity_id=str(request.id),
        new_values={
            "employee_id": str(request.employee_id),
            "time_off_type": request.time_off_type.name,
            "start_date": request.start_date.isoformat(),
            "end_date": request.end_date.isoformat(),
            "duration": str(request.duration),
        },
    )

    db.commit()
    return Envelope(
        data=TimeOffRequestRead.model_validate(request), message="Time off request submitted."
    )


# -- attendance ----------------------------------------------------------


@router.get(
    "/attendance",
    response_model=Envelope[Page[AttendanceRead]],
    summary="My own attendance records",
)
def list_my_attendance(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_ATTENDANCE_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    date_from: date | None = None,
    date_to: date | None = None,
):
    employee = _own_employee(user)
    items, total = AttendanceService(db, org_id).list(
        page=page,
        page_size=page_size,
        employee_id=employee.id,
        date_from=date_from,
        date_to=date_to,
    )
    return Envelope(
        data=Page.build(
            [AttendanceRead.model_validate(a) for a in items], total, page, page_size
        )
    )


@router.post(
    "/attendance/check-in",
    response_model=Envelope[AttendanceRead],
    summary="Check in for today",
    description=(
        "Records today's arrival. Rejected if today already has an entry, so "
        "a second check-in can never overwrite the original arrival time."
    ),
    responses={409: {"description": "Already checked in today"}},
)
def check_in(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_ATTENDANCE_CREATE))],
):
    employee = _own_employee(user)
    record = AttendanceService(db, org_id).check_in(employee)
    db.commit()
    return Envelope(data=AttendanceRead.model_validate(record), message="Checked in.")


@router.post(
    "/attendance/check-out",
    response_model=Envelope[AttendanceRead],
    summary="Check out for today",
    description=(
        "Closes today's open entry and derives worked and overtime hours from "
        "the assigned working schedule."
    ),
    responses={
        404: {"description": "No check-in found for today"},
        422: {"description": "Already checked out"},
    },
)
def check_out(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_ATTENDANCE_CREATE))],
):
    employee = _own_employee(user)
    record = AttendanceService(db, org_id).check_out(employee)
    db.commit()
    return Envelope(data=AttendanceRead.model_validate(record), message="Checked out.")


# -- mail ----------------------------------------------------------------


@router.get(
    "/mail",
    response_model=Envelope[list[MailRead]],
    summary="My inbox",
)
def list_my_mail(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_MAIL_READ))],
):
    mail = MailService(db, org_id).list_for_user(user.id)
    return Envelope(data=[MailRead.model_validate(m) for m in mail])


@router.get(
    "/mail/unread-count",
    response_model=Envelope[int],
    summary="Unread mail count",
)
def get_my_unread_mail_count(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_MAIL_READ))],
):
    return Envelope(data=MailService(db, org_id).unread_count(user.id))


@router.post(
    "/mail/{mail_id}/read",
    response_model=Envelope[MailRead],
    summary="Mark a mail item as read",
)
def mark_my_mail_read(
    mail_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[User, Depends(require_permission(P.OWN_MAIL_READ))],
):
    mail = MailService(db, org_id).mark_read(mail_id, user.id)
    db.commit()
    return Envelope(data=MailRead.model_validate(mail))
