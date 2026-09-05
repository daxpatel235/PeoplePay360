"""Audit logging.

Records who did what to which entity. Deliberately avoids storing secrets:
password hashes, tokens and full bank account numbers are never written here.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.core.tenancy import scoped
from app.models.auth import AuditLog, User

# Never persist these values into audit payloads.
_REDACTED_FIELDS = {
    "password",
    "hashed_password",
    "token",
    "access_token",
    "bank_account_number",
}


def _scrub(values: dict[str, Any] | None) -> dict[str, Any] | None:
    if not values:
        return None
    return {
        key: ("***" if key in _REDACTED_FIELDS else _stringify(value))
        for key, value in values.items()
    }


def _stringify(value: Any) -> Any:
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    return str(value)


class AuditService:
    def __init__(self, db: Session) -> None:
        self.db = db

    def log(
        self,
        *,
        action: str,
        user: User | None = None,
        entity_type: str | None = None,
        entity_id: str | None = None,
        old_values: dict[str, Any] | None = None,
        new_values: dict[str, Any] | None = None,
        ip_address: str | None = None,
        note: str | None = None,
        organization_id: uuid.UUID | None = None,
    ) -> AuditLog:
        """`organization_id` only needs passing explicitly for the one
        endpoint that predates having a user with an organization
        (registration, where the new user *is* the organization); every
        other call site should rely on `user.organization_id`.
        """
        org_id = organization_id or (user.organization_id if user else None)
        if org_id is None:
            raise ValueError("AuditService.log requires an organization_id or a user.")
        entry = AuditLog(
            organization_id=org_id,
            user_id=user.id if user else None,
            actor_name=user.full_name if user else None,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            old_values=_scrub(old_values),
            new_values=_scrub(new_values),
            ip_address=ip_address,
            note=note,
            created_at=utcnow(),
        )
        self.db.add(entry)
        return entry

    def list(
        self,
        *,
        organization_id: uuid.UUID,
        page: int = 1,
        page_size: int = 50,
        action: str | None = None,
        entity_type: str | None = None,
    ) -> tuple[list[AuditLog], int]:
        from sqlalchemy import func

        stmt = scoped(select(AuditLog), AuditLog, organization_id)
        if action:
            stmt = stmt.where(AuditLog.action == action)
        if entity_type:
            stmt = stmt.where(AuditLog.entity_type == entity_type)

        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()
        stmt = (
            stmt.order_by(desc(AuditLog.created_at))
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self.db.execute(stmt).scalars().all()), total
