"""Audit log read access.

AuditService already records who changed what across employees, contracts,
attendance, time off, salary configuration and payroll; this exposes that
trail to the one role allowed to read it.
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.schemas.auth import AuditLogRead
from app.schemas.common import Envelope, Page
from app.services.audit_service import AuditService

router = APIRouter(prefix="/audit-logs", tags=["Audit"])


@router.get(
    "",
    response_model=Envelope[Page[AuditLogRead]],
    summary="List audit log entries",
    description=(
        "Newest first, filterable by `action` (e.g. `payrun.validate`) and "
        "`entity_type` (e.g. `Payslip`). Sensitive values - passwords, tokens "
        "and bank account numbers - are redacted at write time and never appear here."
    ),
)
def list_audit_logs(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.AUDIT_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    action: str | None = None,
    entity_type: str | None = None,
):
    items, total = AuditService(db).list(
        organization_id=org_id,
        page=page,
        page_size=page_size,
        action=action,
        entity_type=entity_type,
    )
    return Envelope(
        data=Page.build(
            [AuditLogRead.model_validate(a) for a in items], total, page, page_size
        )
    )
