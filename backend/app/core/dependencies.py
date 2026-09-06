"""FastAPI dependencies for authentication and permission enforcement."""

from __future__ import annotations

import uuid
from typing import Annotated, Callable

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import AuthenticationError, PermissionDeniedError
from app.core.security import decode_access_token
from app.models.auth import User
from app.models.enums import RoleName

# auto_error=False so a missing header raises our own 401 shape, not FastAPI's.
_bearer = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]


def get_current_user(
    request: Request,
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)] = None,
) -> User:
    if credentials is None or not credentials.credentials:
        raise AuthenticationError("Missing authentication credentials.")

    payload = decode_access_token(credentials.credentials)

    try:
        user_id = uuid.UUID(payload["sub"])
    except (ValueError, KeyError) as exc:
        raise AuthenticationError("Malformed authentication token.") from exc

    user = db.get(User, user_id)
    if user is None:
        raise AuthenticationError("User account no longer exists.")
    if not user.is_active:
        raise AuthenticationError("User account is disabled.")

    request.state.user = user
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_current_organization_id(user: CurrentUser) -> uuid.UUID:
    """Every tenant-scoped service call is keyed off the caller's own
    organization - never a client-supplied id - so a request can never read
    or write another tenant's data by passing a different organization_id.
    """
    return user.organization_id


CurrentOrgId = Annotated[uuid.UUID, Depends(get_current_organization_id)]


def require_permission(*codes: str) -> Callable[..., User]:
    """Dependency factory: caller must hold every listed permission."""

    def _dependency(user: CurrentUser) -> User:
        granted = user.permission_codes
        missing = [c for c in codes if c not in granted]
        if missing:
            raise PermissionDeniedError(
                f"Missing required permission(s): {', '.join(missing)}.",
                details={"required": list(codes), "missing": missing},
            )
        return user

    return _dependency


def require_any_permission(*codes: str) -> Callable[..., User]:
    """Dependency factory: caller must hold at least one listed permission."""

    def _dependency(user: CurrentUser) -> User:
        if not any(c in user.permission_codes for c in codes):
            raise PermissionDeniedError(
                f"Requires one of: {', '.join(codes)}.",
                details={"required_any": list(codes)},
            )
        return user

    return _dependency


def require_role(*roles: str) -> Callable[..., User]:
    def _dependency(user: CurrentUser) -> User:
        if not set(roles) & user.role_names:
            raise PermissionDeniedError(
                f"Requires role: {', '.join(roles)}.", details={"required_roles": list(roles)}
            )
        return user

    return _dependency


def is_admin(user: User) -> bool:
    """ADMIN is the sole unlimited role - the only tier that administers
    users, roles and the audit log."""
    return RoleName.ADMIN in user.role_names


def is_hr_manager(user: User) -> bool:
    """True for the people-side peer (employees, contracts, leave approval).

    Admin is included: it holds every permission both peers do, so anything
    an HR Manager may do, an Admin may do too.
    """
    return bool({RoleName.HR_MANAGER, RoleName.ADMIN} & user.role_names)


def is_payroll_manager(user: User) -> bool:
    """True for the money-side peer (payruns, payslips, payments, salary
    configuration). Admin is included, for the same reason as above."""
    return bool({RoleName.HR_PAYROLL_MANAGER, RoleName.ADMIN} & user.role_names)


def is_user(user: User) -> bool:
    """True for standard employee users (self-service)."""
    return bool({RoleName.USER, RoleName.HR_PAYROLL_USER} & user.role_names)


def assert_can_access_employee(user: User, employee_id: uuid.UUID | str) -> None:
    """Employees may only reach their own record; HR/Payroll/Admin roles may reach permitted ones.

    Called by endpoints that accept an employee_id so a self-service user
    cannot read a colleague's data by changing the path parameter.
    """
    from app.core.permissions import P

    emp_id_str = str(employee_id)
    if user.employee is not None and str(user.employee.id) == emp_id_str:
        return
    if (
        P.EMPLOYEE_READ in user.permission_codes
        or P.EMPLOYEES_READ in user.permission_codes
    ):
        return
    raise PermissionDeniedError("You may only access your own employee record.")
