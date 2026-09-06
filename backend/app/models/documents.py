"""Employee document records."""

from __future__ import annotations

import uuid
from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import Date, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import GUID, Base
from app.models.base import OrgScopedMixin, TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from app.models.hr import Employee


class EmployeeDocument(OrgScopedMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "employee_documents"

    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    document_type: Mapped[str] = mapped_column(String(50), nullable=False)  # ID_PROOF, CONTRACT, TAX_FORM, RESUME, CERTIFICATE
    document_name: Mapped[str] = mapped_column(String(200), nullable=False)
    file_url: Mapped[str | None] = mapped_column(String(500))
    file_size_bytes: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(30), default="VERIFIED", nullable=False)  # VERIFIED, PENDING_REVIEW, EXPIRED
    expiry_date: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)

    employee: Mapped["Employee"] = relationship(lazy="selectin")
