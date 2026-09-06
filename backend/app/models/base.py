"""Shared model mixins."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, String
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


class ArchivableMixin:
    """Reversible removal, in place of destructive delete.

    This product does not hard-delete operational records. Payroll,
    contracts and attendance are financial and legal history: a row that
    vanishes takes its audit trail and every report that referenced it with
    it, and a mis-click becomes unrecoverable. So the destructive-looking
    action in the UI archives instead - the record leaves the default list,
    stops being selectable for new work, and can be restored unchanged.

    Services filter archived rows out of list endpoints by default and
    accept an explicit `include_archived` flag for the "Archived" tab; the
    record is always still reachable by id, so historical references never
    break.

    Note this is distinct from a domain status like ContractStatus.EXPIRED
    or PayrunStatus.CANCELLED, which describe where something is in its
    business lifecycle. Archiving is about visibility in the workspace, and
    the two compose: an EXPIRED contract may be archived or not.
    """

    is_archived: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False, index=True
    )
    archived_at: Mapped[datetime | None] = mapped_column(TZDateTime())
    archived_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL")
    )
    archive_reason: Mapped[str | None] = mapped_column(String(255))
