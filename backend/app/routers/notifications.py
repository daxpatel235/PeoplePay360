"""Notifications: the bell and the notifications screen.

These endpoints read the *mail* table, not the legacy `notifications` one.
That table has a model and read endpoints but no producer anywhere in the
application - every row in it came from the seed script - so a bell backed by
it could only ever show stale fixtures. Real events (time-off submitted and
decided, allocations granted, payslips released) are written by MailService,
so this router presents those under the /notifications URLs the frontend
already calls. One inbox, one source of truth.

/me/mail serves the same rows in "inbox" shape (sender, subject, body); this
router serves them in "notification" shape (title, message, type). They are
two presentations of one table, not two systems.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel

from app.core.dependencies import CurrentOrgId, CurrentUser, DbSession
from app.models.mail import Mail
from app.schemas.common import Envelope
from app.services.mail_service import MailService

router = APIRouter(prefix="/notifications", tags=["Notifications"])

# Maps a mail category onto the tone the UI badges a notification with.
# Unknown categories fall back to ALERT rather than failing, so a new event
# type added later still shows up instead of breaking the bell.
_CATEGORY_TYPE: dict[str, str] = {
    "TIME_OFF_REQUEST": "ALERT",
    "TIME_OFF_DECISION": "INFO",
    "TIME_OFF_ALLOCATION": "SUCCESS",
    "PAYSLIP_AVAILABLE": "SUCCESS",
}

# Where clicking a notification should take the reader.
_CATEGORY_LINK: dict[str, str] = {
    # /hr/leave, not /hr/time-off: the approvals screen is routed under
    # "leave" (src/app/hr/leave), and the other path 404s.
    "TIME_OFF_REQUEST": "/hr/leave",
    "TIME_OFF_DECISION": "/user/leave",
    "TIME_OFF_ALLOCATION": "/user/leave",
    "PAYSLIP_AVAILABLE": "/user/payslips",
}


class NotificationRead(BaseModel):
    id: uuid.UUID
    title: str
    message: str
    # Named to match the frontend's NotificationItem: this is a presentation
    # shape, so it uses `type`/`read` rather than the column names.
    type: str
    read: bool
    link_url: str | None = None
    created_at: datetime | None = None


class UnreadCount(BaseModel):
    unread_count: int


def _to_notification(mail: Mail) -> NotificationRead:
    return NotificationRead(
        id=mail.id,
        title=mail.subject,
        message=mail.body,
        type=_CATEGORY_TYPE.get(mail.category, "ALERT"),
        read=mail.read_at is not None,
        link_url=_CATEGORY_LINK.get(mail.category),
        created_at=mail.created_at,
    )


@router.get(
    "",
    response_model=Envelope[list[NotificationRead]],
    summary="My notifications",
    description="Real system events addressed to the caller, newest first.",
)
def get_my_notifications(db: DbSession, org_id: CurrentOrgId, user: CurrentUser):
    mails = MailService(db, org_id).list_for_user(user.id)
    return Envelope(data=[_to_notification(m) for m in mails[:50]])


# Declared before /{notification_id}/read: FastAPI matches in order, so a
# literal path registered after the UUID parameter would never be reached -
# "unread-count" would be parsed as an id and 422.
@router.get(
    "/unread-count",
    response_model=Envelope[UnreadCount],
    summary="How many notifications are unread",
    description=(
        "Backs the header bell, which polls this every 30 seconds. It "
        "previously 404'd on every poll, so the badge never appeared."
    ),
)
def get_unread_count(db: DbSession, org_id: CurrentOrgId, user: CurrentUser):
    count = MailService(db, org_id).unread_count(user.id)
    return Envelope(data=UnreadCount(unread_count=count))


@router.patch(
    "/mark-all-read",
    response_model=Envelope[UnreadCount],
    summary="Mark every notification read",
    description="Returns the resulting unread count, which is always zero.",
)
def mark_all_read(db: DbSession, org_id: CurrentOrgId, user: CurrentUser):
    service = MailService(db, org_id)
    cleared = service.mark_all_read(user.id)
    db.commit()
    return Envelope(
        data=UnreadCount(unread_count=0),
        message=f"Marked {cleared} notification(s) read.",
    )


@router.patch(
    "/{notification_id}/read",
    response_model=Envelope[NotificationRead],
    summary="Mark one notification read",
    responses={404: {"description": "Not found, or not addressed to you"}},
)
def mark_notification_read(
    notification_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    user: CurrentUser,
):
    # Ownership is enforced inside mark_read, which raises NotFoundError for
    # another user's mail rather than revealing that the id exists.
    mail = MailService(db, org_id).mark_read(notification_id, user.id)
    db.commit()
    return Envelope(data=_to_notification(mail), message="Notification marked as read.")
