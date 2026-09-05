"""An HR Payroll Manager's time-off approval queue: only requests from the
employees linked to their own assigned HR Payroll Users (see
TimeOffService.list_pending_for_manager) - never another manager's team,
mirroring the same strict split as Roles & Access.

Deciding a request sends the requester an in-app "mail" (see MailService)
with the outcome - the closest thing this app has to a notification, since
there is no real email/push infrastructure.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request

from app.core.dependencies import CurrentOrgId, CurrentUser, DbSession, require_permission
from app.core.permissions import P
from app.schemas.common import Envelope
from app.schemas.hr import TimeOffRequestRead
from app.schemas.me import TimeOffDecisionRequest
from app.services.audit_service import AuditService
from app.services.mail_service import MailService, time_off_decision_mail
from app.services.timeoff_service import TimeOffService, is_org_wide_approver

router = APIRouter(prefix="/time-off", tags=["Time Off"])


@router.get(
    "/pending",
    response_model=Envelope[list[TimeOffRequestRead]],
    summary="Time off requests awaiting my decision",
    description="Every SUBMITTED request from an HR Payroll User assigned to me.",
)
def list_pending_time_off(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_APPROVE))],
):
    requests = TimeOffService(db, org_id).list_pending_for_manager(
        user.id, org_wide=is_org_wide_approver(user)
    )
    return Envelope(data=[TimeOffRequestRead.model_validate(r) for r in requests])


@router.post(
    "/{request_id}/approve",
    response_model=Envelope[TimeOffRequestRead],
    summary="Approve a time off request",
)
def approve_time_off(
    request_id: uuid.UUID,
    http_request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_APPROVE))],
):
    return _decide(
        request_id, http_request, db, org_id, user, approved=True, reason=None
    )


@router.post(
    "/{request_id}/refuse",
    response_model=Envelope[TimeOffRequestRead],
    summary="Refuse a time off request",
)
def refuse_time_off(
    request_id: uuid.UUID,
    payload: TimeOffDecisionRequest,
    http_request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.TIMEOFF_APPROVE))],
):
    return _decide(
        request_id, http_request, db, org_id, user, approved=False, reason=payload.reason
    )


def _decide(
    request_id: uuid.UUID,
    http_request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    acting_user: CurrentUser,
    *,
    approved: bool,
    reason: str | None,
) -> Envelope[TimeOffRequestRead]:
    service = TimeOffService(db, org_id)
    request = service.get_request(request_id)
    previous_status = request.status
    request = service.decide(
        request, approved=approved, acting_user=acting_user, rejection_reason=reason
    )

    employee = request.employee
    if employee.user_id:
        subject, body = time_off_decision_mail(
            employee_full_name=employee.full_name,
            time_off_type_name=request.time_off_type.name,
            start_date=request.start_date.isoformat(),
            end_date=request.end_date.isoformat(),
            approved=approved,
            decided_by_name=acting_user.full_name,
            rejection_reason=reason,
        )
        MailService(db, org_id).send(
            recipient_user_id=employee.user_id,
            sender_name=acting_user.full_name,
            category="TIME_OFF_DECISION",
            subject=subject,
            body=body,
            related_entity_type="TimeOffRequest",
            related_entity_id=str(request.id),
        )

    # Approving consumes an allocation balance, so the decision is a
    # privileged, balance-affecting action and belongs in the audit trail.
    AuditService(db).log(
        action="timeoff.approve" if approved else "timeoff.refuse",
        user=acting_user,
        entity_type="TimeOffRequest",
        entity_id=str(request.id),
        old_values={"status": previous_status},
        new_values={
            "status": request.status,
            "employee_id": str(request.employee_id),
            "duration": str(request.duration),
            "allocation_id": str(request.allocation_id) if request.allocation_id else None,
            "rejection_reason": reason,
        },
        ip_address=http_request.client.host if http_request.client else None,
    )

    db.commit()
    verb = "approved" if approved else "refused"
    return Envelope(
        data=TimeOffRequestRead.model_validate(request), message=f"Request {verb}."
    )
