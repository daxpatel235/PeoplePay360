"""Roles & Access: two cleanly split management screens.

- HR Manager manages HR Payroll Managers only (assign/clear that role,
  edit permissions, activate/deactivate), plus a read-only, grouped view
  of every HR Payroll User in the organization.
- HR Payroll Manager manages only the HR Payroll Users assigned to them.

Enforced server-side by UserManagementService - every change here takes
effect on that user's very next request.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request

from app.core.dependencies import (
    CurrentOrgId,
    CurrentUser,
    DbSession,
    require_any_permission,
)
from app.core.permissions import P
from app.schemas.common import Envelope
from app.schemas.users import (
    AssignRoleRequest,
    EffectivePermissionRead,
    ManagedUserRead,
    PayrollManagerOptionRead,
    SetActiveRequest,
    SetOverrideRequest,
    UserPermissionsRead,
)
from app.services.audit_service import AuditService
from app.services.user_management_service import UserManagementService

router = APIRouter(prefix="/users", tags=["Roles & Access"])

# Either tier of manager may reach these endpoints; UserManagementService
# enforces exactly which users each may actually see or touch.
_can_manage_someone = require_any_permission(P.ROLE_MANAGE, P.PAYROLL_USER_MANAGE)


def _to_managed_read(user) -> ManagedUserRead:
    return ManagedUserRead(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        roles=[{"id": r.id, "name": r.name, "description": r.description} for r in user.roles],
        permissions=sorted(user.permission_codes),
        override_count=len(user.permission_overrides),
        employee_id=user.employee.id if user.employee else None,
        managed_by_id=user.managed_by_id,
        managed_by_name=user.managed_by.full_name if user.managed_by else None,
    )


@router.get(
    "",
    response_model=Envelope[list[ManagedUserRead]],
    summary="List every user the caller can manage",
    description=(
        "HR Manager gets every HR Payroll Manager in the organization; an HR "
        "Payroll Manager gets only the HR Payroll Users assigned to them - "
        "the roster behind the Roles & Access screen."
    ),
)
def list_manageable_users(
    db: DbSession,
    org_id: CurrentOrgId,
    acting_user: Annotated[Any, Depends(_can_manage_someone)],
    role: str | None = Query(None),
    search: str | None = Query(None),
):
    users = UserManagementService(db, org_id).list_manageable(
        acting_user=acting_user, role=role, search=search
    )
    return Envelope(data=[_to_managed_read(u) for u in users])


@router.get(
    "/payroll-roster",
    response_model=Envelope[list[ManagedUserRead]],
    summary="Every HR Payroll User, grouped by manager (HR Manager, read-only)",
    description=(
        "HR Manager's oversight view of the Payroll User tier it no longer "
        "edits directly - each entry carries managed_by_id/managed_by_name "
        "so the frontend can group them under their HR Payroll Manager."
    ),
)
def payroll_roster(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_any_permission(P.ROLE_MANAGE))],
):
    users = UserManagementService(db, org_id).list_payroll_roster()
    return Envelope(data=[_to_managed_read(u) for u in users])


@router.get(
    "/payroll-managers",
    response_model=Envelope[list[PayrollManagerOptionRead]],
    summary="Active HR Payroll Managers - options for the 'reports to' field",
)
def payroll_managers(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_any_permission(P.ROLE_MANAGE))],
):
    managers = UserManagementService(db, org_id).list_payroll_managers()
    return Envelope(
        data=[
            PayrollManagerOptionRead(id=m.id, full_name=m.full_name, email=m.email)
            for m in managers
        ]
    )


@router.get(
    "/assignable-roles",
    response_model=Envelope[list[str]],
    summary="Roles the caller may assign",
)
def assignable_roles(
    db: DbSession,
    org_id: CurrentOrgId,
    acting_user: Annotated[Any, Depends(_can_manage_someone)],
):
    roles = UserManagementService(db, org_id).assignable_roles(acting_user)
    return Envelope(data=list(roles))


@router.get(
    "/{user_id}/permissions",
    response_model=Envelope[UserPermissionsRead],
    summary="A user's full effective permission breakdown",
    description=(
        "Every permission in the system, flagged with whether the user's role "
        "grants it and whether an individual override changes that - what the "
        "Roles & Access detail panel renders as a toggle list."
    ),
)
def get_user_permissions(
    user_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    acting_user: Annotated[Any, Depends(_can_manage_someone)],
):
    service = UserManagementService(db, org_id)
    user = service.get(user_id)
    service.assert_can_view(user, acting_user=acting_user)
    permissions = service.effective_permissions(user)
    return Envelope(
        data=UserPermissionsRead(
            user_id=user.id,
            full_name=user.full_name,
            role=next(iter(user.role_names), None),
            permissions=[
                EffectivePermissionRead(
                    code=p.code, description=p.description, from_role=p.from_role,
                    override=p.override,
                )
                for p in permissions
            ],
        )
    )


@router.post(
    "/{user_id}/role",
    response_model=Envelope[ManagedUserRead],
    summary="Assign a user's role",
    description=(
        "HR Manager may assign/clear HR Payroll Manager; an HR Payroll "
        "Manager may assign/clear HR Payroll User for their own reports. "
        "Pass role: null to clear entirely, leaving the user with only the "
        "self-service baseline. Takes effect on their next request - no "
        "re-login required."
    ),
    responses={403: {"description": "Not authorized to assign this role to this user"}},
)
def assign_role(
    user_id: uuid.UUID,
    payload: AssignRoleRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    acting_user: Annotated[Any, Depends(_can_manage_someone)],
):
    service = UserManagementService(db, org_id)
    user = service.get(user_id)
    before_roles = sorted(user.role_names)
    user = service.assign_role(user, payload.role, acting_user=acting_user)

    AuditService(db).log(
        action="user.role_assigned",
        user=acting_user,
        entity_type="User",
        entity_id=str(user.id),
        old_values={"roles": before_roles},
        new_values={"roles": sorted(user.role_names)},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    message = f"Role updated to {payload.role}." if payload.role else "Role cleared; user now has self-service access only."
    return Envelope(data=_to_managed_read(user), message=message)


@router.put(
    "/{user_id}/permissions/{permission_code}",
    response_model=Envelope[ManagedUserRead],
    summary="Grant or revoke one permission for a user",
    description=(
        "Sets an individual override on top of the user's role. A revoke wins "
        "over a role grant; a grant adds a permission the role doesn't include. "
        "Effective immediately on the user's next request."
    ),
)
def set_permission_override(
    user_id: uuid.UUID,
    permission_code: str,
    payload: SetOverrideRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    acting_user: Annotated[Any, Depends(_can_manage_someone)],
):
    service = UserManagementService(db, org_id)
    user = service.get(user_id)
    user = service.set_override(
        user, permission_code, payload.granted, reason=payload.reason, acting_user=acting_user
    )

    AuditService(db).log(
        action="user.permission_override_set",
        user=acting_user,
        entity_type="User",
        entity_id=str(user.id),
        new_values={
            "permission": permission_code,
            "granted": payload.granted,
            "reason": payload.reason,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    verb = "granted" if payload.granted else "revoked"
    return Envelope(data=_to_managed_read(user), message=f"Permission {verb}.")


@router.delete(
    "/{user_id}/permissions/{permission_code}",
    response_model=Envelope[ManagedUserRead],
    summary="Clear an override, reverting to the role default",
)
def clear_permission_override(
    user_id: uuid.UUID,
    permission_code: str,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    acting_user: Annotated[Any, Depends(_can_manage_someone)],
):
    service = UserManagementService(db, org_id)
    user = service.get(user_id)
    user = service.clear_override(user, permission_code, acting_user=acting_user)

    AuditService(db).log(
        action="user.permission_override_cleared",
        user=acting_user,
        entity_type="User",
        entity_id=str(user.id),
        new_values={"permission": permission_code},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=_to_managed_read(user), message="Override cleared.")


@router.post(
    "/{user_id}/active",
    response_model=Envelope[ManagedUserRead],
    summary="Activate or deactivate a user account",
)
def set_active(
    user_id: uuid.UUID,
    payload: SetActiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    acting_user: Annotated[Any, Depends(_can_manage_someone)],
):
    service = UserManagementService(db, org_id)
    user = service.get(user_id)
    user = service.set_active(user, payload.is_active, acting_user=acting_user)

    AuditService(db).log(
        action="user.active_set",
        user=acting_user,
        entity_type="User",
        entity_id=str(user.id),
        new_values={"is_active": payload.is_active},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    verb = "activated" if payload.is_active else "deactivated"
    return Envelope(data=_to_managed_read(user), message=f"Account {verb}.")
