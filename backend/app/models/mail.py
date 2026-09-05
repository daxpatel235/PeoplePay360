"""Internal, in-app mail: a general-purpose inbox for system-generated
notifications (time-off decisions today; payslip/contract events etc. can
reuse the same table later). Not a real email pipeline - no SMTP, nothing
leaves the database. Read entirely through GET /me/mail; a manager's
approve/reject action is the only thing that writes to it right now.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import GUID, Base, TZDateTime
from app.models.base import OrgScopedMixin, TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from app.models.auth import User


class Mail(OrgScopedMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "mail"
    __table_args__ = (
        Index("ix_mail_recipient_created", "recipient_user_id", "created_at"),
    )

    recipient_user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    sender_name: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[str] = mapped_column(
        String(40), nullable=False, index=True
    )  # e.g. "TIME_OFF_DECISION"
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)

    # Optional back-reference to whatever this mail is about, so the UI can
    # deep-link ("View request") without parsing the body.
    related_entity_type: Mapped[str | None] = mapped_column(String(50))
    related_entity_id: Mapped[str | None] = mapped_column(String(64))

    read_at: Mapped[datetime | None] = mapped_column(TZDateTime())

    recipient: Mapped["User"] = relationship("User", foreign_keys=[recipient_user_id])
