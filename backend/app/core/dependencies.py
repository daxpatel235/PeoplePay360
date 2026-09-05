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


def is_hr_manager(user: User) -> bool:
    """HR_MANAGER is the sole top authority - there is no separate ADMIN role."""
    return RoleName.HR_MANAGER in user.role_names


def assert_can_access_employee(user: User, employee_id: uuid.UUID) -> None:
    """Employees may only reach their own record; HR roles may reach any.

    Called by endpoints that accept an employee_id so a self-service user
    cannot read a colleague's data by changing the path parameter.
    """
    from app.core.permissions import P

    if P.EMPLOYEE_READ in user.permission_codes:
        return
    if user.employee is not None and user.employee.id == employee_id:
        return
    raise PermissionDeniedError("You may only access your own employee record.")
