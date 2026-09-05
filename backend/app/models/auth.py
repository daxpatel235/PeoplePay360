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
    UniqueConstraint,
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

    # The HR Payroll Manager this user (an HR Payroll User) reports to.
    # Required whenever role=HR_PAYROLL_USER (enforced in
    # UserManagementService, not the database, since the column must stay
    # nullable for every other role). Cleared when the role changes away
    # from HR_PAYROLL_USER. Never set for HR_PAYROLL_MANAGER/HR_MANAGER -
    # those tiers have no manager within this app's hierarchy.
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
    employee: Mapped["Employee | None"] = relationship(
        back_populates="user", uselist=False
    )
    permission_overrides: Mapped[list["UserPermissionOverride"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="selectin",
        foreign_keys="UserPermissionOverride.user_id",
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
        """Effective permissions: role defaults (+ self-service baseline),
        then per-user overrides.

        A REVOKE override always wins over a role grant; a GRANT override
        adds a permission the user's roles don't otherwise carry. This is
        what every authorization check in the app must use - never
        role_permission_codes directly - so an HR Manager's override takes
        effect immediately on the very next request, with no re-login.
        """
        effective = set(self.role_permission_codes)
        for override in self.permission_overrides:
            if override.granted:
                effective.add(override.permission_code)
            else:
                effective.discard(override.permission_code)
        return effective

    def has_permission(self, code: str) -> bool:
        return code in self.permission_codes


class UserPermissionOverride(UUIDMixin, TimestampMixin, Base):
    """A single user's grant/revoke of one permission, layered on top of
    their role's defaults.

    Set by an HR Manager from the Roles & Access screen. Because
    User.permission_codes reads this table on every request, a change here
    is enforced on the very next API call - no re-login, no token refresh,
    no client-side trust required.
    """

    __tablename__ = "user_permission_overrides"
    __table_args__ = (
        UniqueConstraint("user_id", "permission_code", name="uq_user_permission_override"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    permission_code: Mapped[str] = mapped_column(String(100), nullable=False)
    # True = grant this permission even if no role provides it.
    # False = revoke this permission even if a role would otherwise grant it.
    granted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    reason: Mapped[str | None] = mapped_column(String(255))
    set_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL")
    )

    user: Mapped[User] = relationship(
        back_populates="permission_overrides", foreign_keys=[user_id]
    )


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
