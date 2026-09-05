"""Schemas for the Roles & Access screen: role assignment and per-user
permission overrides, all enforced server-side by UserManagementService.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.auth import RoleRead


class ManagedUserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
    is_active: bool
    last_login_at: datetime | None = None
    roles: list[RoleRead] = []
    permissions: list[str] = []
    override_count: int = 0
    employee_id: uuid.UUID | None = None
    managed_by_id: uuid.UUID | None = None
    managed_by_name: str | None = None


class PayrollManagerOptionRead(BaseModel):
    """One entry in the "reports to" dropdown shown when assigning the HR
    Payroll User role."""

    id: uuid.UUID
    full_name: str
    email: EmailStr


class AssignRoleRequest(BaseModel):
    role: str | None = Field(
        default=None,
        description="One of the assignable role names, or null to clear the user's "
        "role entirely and leave them with only the self-service baseline "
        "(view own profile/payslips/attendance, request own time off).",
    )


class EffectivePermissionRead(BaseModel):
    code: str
    description: str
    from_role: bool
    override: bool | None = Field(
        None, description="null = no override, true = individually granted, "
        "false = individually revoked."
    )

    @property
    def effective(self) -> bool:
        return self.override if self.override is not None else self.from_role


class UserPermissionsRead(BaseModel):
    user_id: uuid.UUID
    full_name: str
    role: str | None
    permissions: list[EffectivePermissionRead]


class SetOverrideRequest(BaseModel):
    granted: bool
    reason: str | None = Field(None, max_length=255)


class SetActiveRequest(BaseModel):
    is_active: bool
