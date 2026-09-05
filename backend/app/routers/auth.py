"""Authentication endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Request, status
from sqlalchemy import select

from app.core.config import settings
from app.core.database import utcnow
from app.core.dependencies import CurrentUser, DbSession
from app.core.exceptions import AuthenticationError
from app.core.security import create_access_token, verify_password
from app.models.auth import User
from app.schemas.auth import (
    LoginRequest,
    LoginResponse,
    RegisterRequest,
    RegisterResponse,
    TokenResponse,
    UserRead,
)
from app.schemas.common import Envelope
from app.services.audit_service import AuditService
from app.services.organization_service import OrganizationService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _to_user_read(user: User) -> UserRead:
    return UserRead(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        roles=[{"id": r.id, "name": r.name, "description": r.description} for r in user.roles],
        permissions=sorted(user.permission_codes),
        employee_id=user.employee.id if user.employee else None,
        organization_id=user.organization_id,
        organization_name=user.organization.name if user.organization else "",
    )


@router.post(
    "/register",
    response_model=Envelope[RegisterResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Register a new organization",
    description=(
        "Creates a brand-new organization (tenant) and its founding HR "
        "Manager account, then logs them in immediately. This is the only "
        "public endpoint that creates data - every other user is created "
        "afterwards by that HR Manager from Roles & Access, so signing up "
        "can never grant access to an existing company's data."
    ),
    responses={409: {"description": "Email already in use"}},
)
def register(payload: RegisterRequest, request: Request, db: DbSession):
    service = OrganizationService(db)
    organization, user = service.register(
        organization_name=payload.organization_name,
        admin_full_name=payload.full_name,
        email=str(payload.email),
        password=payload.password,
    )

    AuditService(db).log(
        action="organization.register",
        user=user,
        entity_type="Organization",
        entity_id=str(organization.id),
        new_values={"name": organization.name, "slug": organization.slug},
        ip_address=request.client.host if request.client else None,
        organization_id=organization.id,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(str(user.id))
    return Envelope(
        data=RegisterResponse(
            token=TokenResponse(
                access_token=token, expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
            ),
            user=_to_user_read(user),
        ),
        message=f"Organization '{organization.name}' created.",
    )


@router.post(
    "/login",
    response_model=Envelope[LoginResponse],
    summary="Authenticate and obtain an access token",
    description=(
        "Verifies credentials and returns a JWT access token together with the "
        "user's roles and resolved permission codes."
    ),
    responses={401: {"description": "Invalid credentials"}},
)
def login(payload: LoginRequest, request: Request, db: DbSession):
    user = db.execute(
        select(User).where(User.email == str(payload.email).lower())
    ).scalars().first()

    # Identical error for unknown user and bad password - no account enumeration.
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise AuthenticationError("Incorrect email or password.")
    if not user.is_active:
        raise AuthenticationError("This account is disabled.")

    user.last_login_at = utcnow()
    AuditService(db).log(
        action="auth.login",
        user=user,
        entity_type="User",
        entity_id=str(user.id),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    token = create_access_token(str(user.id))
    return Envelope(
        data=LoginResponse(
            token=TokenResponse(
                access_token=token,
                expires_in_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
            ),
            user=_to_user_read(user),
        ),
        message="Login successful.",
    )


@router.get(
    "/me",
    response_model=Envelope[UserRead],
    summary="Current authenticated user",
    description="Returns the authenticated user with roles and permission codes.",
)
def me(user: CurrentUser):
    return Envelope(data=_to_user_read(user))


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Log out",
    description=(
        "Records a logout audit entry. Tokens are stateless, so the client must "
        "discard the token."
    ),
)
def logout(user: CurrentUser, request: Request, db: DbSession):
    AuditService(db).log(
        action="auth.logout",
        user=user,
        entity_type="User",
        entity_id=str(user.id),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return {"message": "Logged out."}
