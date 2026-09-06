"""Authentication, RBAC and audit models."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    Index,
    String,
    Table,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import GUID, Base, JSONBType, TZDateTime
from app.models.base import OrgScopedMixin, TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from app.models.hr import Employee


class Organization(UUIDMixin, TimestampMixin, Base):
    """A tenant. Created by POST /auth/register, which also creates its
    founding HR Manager. Every other tenant-owned table hangs off this via
    OrgScopedMixin (see app.models.base) or a join to one that does.
    """

    __tablename__ = "organizations"

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


role_permissions = Table(
    "role_permissions",
    Base.metadata,
    Column("role_id", GUID(), ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
    Column(
        "permission_id",
        GUID(),
        ForeignKey("permissions.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)

user_roles = Table(
    "user_roles",
    Base.metadata,
    Column("user_id", GUID(), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("role_id", GUID(), ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
)


class Permission(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "permissions"

    code: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(String(255))

    roles: Mapped[list["Role"]] = relationship(
        secondary=role_permissions, back_populates="permissions"
    )


class Role(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "roles"

    name: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(String(255))

    permissions: Mapped[list[Permission]] = relationship(
        secondary=role_permissions, back_populates="roles", lazy="selectin"
    )
    users: Mapped[list["User"]] = relationship(
        secondary=user_roles, back_populates="roles"
    )


class User(OrgScopedMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "users"

    # Globally unique (not per-organization): one email is one account
    # across the whole platform, so login is a single email+password lookup
    # with no organization selection step.
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_login_at: Mapped[datetime | None] = mapped_column(TZDateTime())

    # The manager this user (a self-service employee) reports to, set when
    # the account is created. Drives time-off approval routing: a request is
    # decided by this manager, or by an org-wide approver (see
    # TimeOffService.is_org_wide_approver). Nullable, because the manager
    # tiers and Admin report to nobody within this app's hierarchy.
    managed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), index=True
    )

    organization: Mapped["Organization"] = relationship(lazy="selectin")
    roles: Mapped[list[Role]] = relationship(
        secondary=user_roles, back_populates="users", lazy="selectin"
    )
    managed_by: Mapped["User | None"] = relationship(
        remote_side="User.id", foreign_keys=[managed_by_id], lazy="selectin"
    )
    # foreign_keys is explicit because Employee now has two FKs to users:
    # user_id (the login this employee record belongs to) and archived_by
    # (who archived it). Only the former defines this relationship.
    employee: Mapped["Employee | None"] = relationship(
        back_populates="user",
        uselist=False,
        foreign_keys="Employee.user_id",
    )
    @property
    def role_names(self) -> set[str]:
        return {r.name for r in self.roles}

    @property
    def role_permission_codes(self) -> set[str]:
        """Permissions granted by role membership, plus the self-service
        baseline every authenticated user has regardless of role.

        There is no EMPLOYEE role: a user assigned none of the three
        assignable roles still gets exactly SELF_SERVICE (view own
        profile/payslips/attendance, request own time off) and nothing more.
        """
        from app.core.permissions import SELF_SERVICE

        role_grants = {p.code for role in self.roles for p in role.permissions}
        return role_grants | SELF_SERVICE

    @property
    def permission_codes(self) -> set[str]:
        """Effective permissions: exactly the user's role grants plus the
        self-service baseline.

        The four-role matrix is fixed and there are no per-user overrides,
        so a user's authority is entirely determined by which role they
        hold. Every authorization check in the app uses this.
        """
        return set(self.role_permission_codes)

    def has_permission(self, code: str) -> bool:
        return code in self.permission_codes


class AuditLog(OrgScopedMixin, UUIDMixin, Base):
    """Append-only record of significant operations."""

    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_entity", "entity_type", "entity_id"),
        Index("ix_audit_created", "created_at"),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    actor_name: Mapped[str | None] = mapped_column(String(200))
    action: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    entity_type: Mapped[str | None] = mapped_column(String(100))
    entity_id: Mapped[str | None] = mapped_column(String(64))
    old_values: Mapped[dict[str, Any] | None] = mapped_column(JSONBType())
    new_values: Mapped[dict[str, Any] | None] = mapped_column(JSONBType())
    ip_address: Mapped[str | None] = mapped_column(String(64))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), nullable=False, index=True)
