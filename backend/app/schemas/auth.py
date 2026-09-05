"""Authentication and user schemas."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class RegisterRequest(BaseModel):
    """Creates a brand-new organization and its founding HR Manager.

    This is the only public endpoint that creates data. Every other user
    is created afterwards by that HR Manager via the Roles & Access screen.
    """

    organization_name: str = Field(min_length=2, max_length=200)
    full_name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int


class RoleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None = None


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
    is_active: bool
    last_login_at: datetime | None = None
    roles: list[RoleRead] = []
    permissions: list[str] = []
    employee_id: uuid.UUID | None = None
    organization_id: uuid.UUID
    organization_name: str


class LoginResponse(BaseModel):
    token: TokenResponse
    user: UserRead


class RegisterResponse(BaseModel):
    token: TokenResponse
    user: UserRead
