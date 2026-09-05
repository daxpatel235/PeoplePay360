"""Organization (tenant) signup.

POST /auth/register is the only public endpoint that creates data: it
creates a brand-new Organization and its founding HR Manager account in one
transaction. Every other user is created afterwards by that HR Manager via
the Roles & Access screen (see UserManagementService) - there is no other
way to join an existing organization, so a self-registration can never
grant someone access to a company they don't already run.
"""

from __future__ import annotations

import re
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError
from app.core.security import hash_password
from app.models.auth import Organization, Role, User
from app.models.enums import RoleName

_SLUG_RE = re.compile(r"[^a-z0-9]+")


def slugify(name: str) -> str:
    slug = _SLUG_RE.sub("-", name.strip().lower()).strip("-")
    return slug or "org"


class OrganizationService:
    def __init__(self, db: Session) -> None:
        self.db = db

    def register(
        self, *, organization_name: str, admin_full_name: str, email: str, password: str
    ) -> tuple[Organization, User]:
        email_norm = email.strip().lower()
        if self.db.execute(select(User).where(User.email == email_norm)).scalars().first():
            raise ConflictError(f"An account with email {email_norm} already exists.")

        manager_role = self.db.execute(
            select(Role).where(Role.name == str(RoleName.HR_MANAGER))
        ).scalars().first()
        if manager_role is None:
            # Should never happen outside a broken deployment: the role
            # catalogue is seeded once at startup, not per-organization.
            raise ConflictError(
                "The HR_MANAGER role has not been provisioned on this server.",
                code="ROLE_CATALOGUE_MISSING",
                status_code=500,
            )

        organization = Organization(
            name=organization_name.strip(),
            slug=self._unique_slug(organization_name),
        )
        self.db.add(organization)
        self.db.flush()

        user = User(
            organization_id=organization.id,
            email=email_norm,
            full_name=admin_full_name.strip(),
            hashed_password=hash_password(password),
            is_active=True,
        )
        user.roles = [manager_role]
        self.db.add(user)
        self.db.flush()

        return organization, user

    def _unique_slug(self, name: str) -> str:
        base = slugify(name)
        candidate = base
        suffix = 1
        while self.db.execute(
            select(Organization).where(Organization.slug == candidate)
        ).scalars().first():
            suffix += 1
            candidate = f"{base}-{suffix}"
        return candidate
