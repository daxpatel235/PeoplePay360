"""Shared model mixins."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import GUID, TZDateTime, new_uuid, utcnow


class UUIDMixin:
    id: Mapped[uuid.UUID] = mapped_column(
        GUID(), primary_key=True, default=new_uuid, index=True
    )


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        TZDateTime(), default=utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False
    )


class OrgScopedMixin:
    """Every tenant-owned root entity carries its organization directly.

    Applied only to tables that are queried/listed on their own (employees,
    contracts, payruns, ...) - child rows reached only through an
    already-scoped parent (salary_rules via salary_structures, payslip_lines
    via payslips, etc.) inherit scope through that join instead, to avoid
    denormalized columns that could drift from their parent.

    Every service query in this app MUST filter by organization_id from the
    authenticated user - see app.core.dependencies.CurrentUser and
    app.core.tenancy. There is no database-level row-security fallback in
    SQLite/dev; this is an application-layer contract enforced by services.
    """

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
