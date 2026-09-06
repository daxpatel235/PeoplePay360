"""Salary structure and salary rule configuration endpoints.

These are live configuration, not mockups: the payroll engine reads the
active rules of the selected structure, in `sequence` order, when computing
every payslip. Read access is granted to payroll users; write access is
restricted to the payroll manager tier.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.schemas.common import (
    ArchiveRequest,
    DuplicateRequest,
    Envelope,
    Page,
    SetActiveRequest,
)
from app.schemas.payroll import (
    SalaryRuleCreate,
    SalaryRuleRead,
    SalaryRuleReorder,
    SalaryRuleUpdate,
    SalaryStructureCreate,
    SalaryStructureRead,
    SalaryStructureUpdate,
)
from app.services.audit_service import AuditService
from app.services.salary_structure_service import SalaryStructureService

router = APIRouter(prefix="/salary-structures", tags=["Salary Configuration"])


# --------------------------------------------------------------------------
# Structures
# --------------------------------------------------------------------------


@router.get(
    "",
    response_model=Envelope[Page[SalaryStructureRead]],
    summary="List salary structures",
    description=(
        "Includes each structure's rule count and its rules. Pass "
        "`archived=true` for the Archived tab - archived structures are "
        "hidden here by default but are never deleted."
    ),
)
def list_structures(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.SALARY_STRUCTURE_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    active_only: bool = False,
    archived: bool = Query(False, description="Show archived structures instead."),
):
    items, total = SalaryStructureService(db, org_id).list(
        page=page, page_size=page_size, active_only=active_only, archived=archived
    )
    return Envelope(
        data=Page.build(
            [SalaryStructureRead.model_validate(s) for s in items], total, page, page_size
        )
    )


@router.post(
    "",
    response_model=Envelope[SalaryStructureRead],
    status_code=status.HTTP_201_CREATED,
    summary="Create a salary structure",
    description="Rules may be supplied inline; each is validated on save.",
    responses={409: {"description": "Structure code already in use"}},
)
def create_structure(
    payload: SalaryStructureCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_STRUCTURE_CREATE))],
):
    structure = SalaryStructureService(db, org_id).create(
        payload.model_dump(exclude_unset=True)
    )
    AuditService(db).log(
        action="salary_structure.create",
        user=user,
        entity_type="SalaryStructure",
        entity_id=str(structure.id),
        new_values={
            "code": structure.code,
            "name": structure.name,
            "rule_count": structure.rule_count,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=SalaryStructureRead.model_validate(structure),
        message="Salary structure created.",
    )


@router.get(
    "/{structure_id}",
    response_model=Envelope[SalaryStructureRead],
    summary="Get a salary structure",
)
def get_structure(
    structure_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.SALARY_STRUCTURE_READ))],
):
    structure = SalaryStructureService(db, org_id).get(structure_id)
    return Envelope(data=SalaryStructureRead.model_validate(structure))


@router.patch(
    "/{structure_id}",
    response_model=Envelope[SalaryStructureRead],
    summary="Update a salary structure",
)
def update_structure(
    structure_id: uuid.UUID,
    payload: SalaryStructureUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_STRUCTURE_UPDATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.get(structure_id)
    before = {"name": structure.name, "active": structure.active}

    structure = service.update(structure, payload.model_dump(exclude_unset=True))

    AuditService(db).log(
        action="salary_structure.update",
        user=user,
        entity_type="SalaryStructure",
        entity_id=str(structure.id),
        old_values=before,
        new_values={"name": structure.name, "active": structure.active},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=SalaryStructureRead.model_validate(structure),
        message="Salary structure updated.",
    )


# ---------------------------------------------------------------------------
# Structure lifecycle - this API has no salary structure DELETE. Past
# payruns are only explicable against the structure that produced them.
# ---------------------------------------------------------------------------


@router.post(
    "/{structure_id}/archive",
    response_model=Envelope[SalaryStructureRead],
    summary="Archive a salary structure (reversible)",
    description=(
        "Hides a structure from the workspace. Refused when any payrun "
        "references it - deactivate it instead to stop it being offered for "
        "new payruns while its history stays explicable."
    ),
    responses={409: {"description": "Structure is used by a payrun"}},
)
def archive_structure(
    structure_id: uuid.UUID,
    payload: ArchiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_STRUCTURE_DELETE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.archive(
        service.get(structure_id), actor=user, reason=payload.reason
    )
    AuditService(db).log(
        action="salary_structure.archive",
        user=user,
        entity_type="SalaryStructure",
        entity_id=str(structure_id),
        new_values={"code": structure.code, "reason": payload.reason},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=SalaryStructureRead.model_validate(structure),
        message=f"Structure {structure.code} archived. Restore at any time.",
    )


@router.post(
    "/{structure_id}/restore",
    response_model=Envelope[SalaryStructureRead],
    summary="Restore an archived salary structure",
)
def restore_structure(
    structure_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_STRUCTURE_UPDATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.restore(service.get(structure_id), actor=user)
    AuditService(db).log(
        action="salary_structure.restore",
        user=user,
        entity_type="SalaryStructure",
        entity_id=str(structure_id),
        new_values={"code": structure.code},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=SalaryStructureRead.model_validate(structure),
        message=f"Structure {structure.code} restored.",
    )


@router.post(
    "/{structure_id}/active",
    response_model=Envelope[SalaryStructureRead],
    summary="Activate or deactivate a salary structure",
    description=(
        "Deactivating stops a structure being offered for new payruns "
        "without touching any payrun already computed against it."
    ),
)
def set_structure_active(
    structure_id: uuid.UUID,
    payload: SetActiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_STRUCTURE_UPDATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.set_active(service.get(structure_id), payload.is_active)
    AuditService(db).log(
        action="salary_structure.active_set",
        user=user,
        entity_type="SalaryStructure",
        entity_id=str(structure_id),
        new_values={"active": structure.active},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    verb = "activated" if payload.is_active else "deactivated"
    return Envelope(
        data=SalaryStructureRead.model_validate(structure),
        message=f"Structure {structure.code} {verb}.",
    )


@router.post(
    "/{structure_id}/duplicate",
    response_model=Envelope[SalaryStructureRead],
    status_code=status.HTTP_201_CREATED,
    summary="Duplicate a salary structure with all its rules",
    description=(
        "This is how a new revision is made: duplicate, adjust the copy, "
        "then point new payruns at it. The original is untouched, so "
        "historical payruns stay reproducible."
    ),
    responses={409: {"description": "Structure code already in use"}},
)
def duplicate_structure(
    structure_id: uuid.UUID,
    payload: DuplicateRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_STRUCTURE_CREATE))],
):
    service = SalaryStructureService(db, org_id)
    source = service.get(structure_id)
    clone = service.duplicate(
        source,
        code=payload.code.strip().upper(),
        name=payload.name or f"{source.name} (copy)",
    )
    AuditService(db).log(
        action="salary_structure.duplicate",
        user=user,
        entity_type="SalaryStructure",
        entity_id=str(clone.id),
        new_values={
            "code": clone.code,
            "copied_from": source.code,
            "rules": len(clone.rules),
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=SalaryStructureRead.model_validate(clone),
        message=f"Structure {clone.code} created from {source.code} with "
        f"{len(clone.rules)} rule(s).",
    )


# --------------------------------------------------------------------------
# Rules
# --------------------------------------------------------------------------


@router.get(
    "/{structure_id}/rules",
    response_model=Envelope[list[SalaryRuleRead]],
    summary="List a structure's salary rules",
    description="Returned in execution (`sequence`) order.",
)
def list_rules(
    structure_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.SALARY_RULE_READ))],
):
    structure = SalaryStructureService(db, org_id).get(structure_id)
    return Envelope(data=[SalaryRuleRead.model_validate(r) for r in structure.rules])


@router.post(
    "/{structure_id}/rules",
    response_model=Envelope[SalaryRuleRead],
    status_code=status.HTTP_201_CREATED,
    summary="Add a salary rule",
    description=(
        "FIXED rules need an `amount`, PERCENTAGE rules a `percentage` and "
        "`percentage_base`, FORMULA rules a `formula` - which is parsed and "
        "safety-checked before it is stored."
    ),
    responses={422: {"description": "Rule configuration is invalid"}},
)
def add_rule(
    structure_id: uuid.UUID,
    payload: SalaryRuleCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_RULE_CREATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.get(structure_id)
    rule = service.add_rule(structure, payload.model_dump(exclude_unset=True))

    AuditService(db).log(
        action="salary_rule.create",
        user=user,
        entity_type="SalaryRule",
        entity_id=str(rule.id),
        new_values={
            "structure_id": str(structure_id),
            "code": rule.code,
            "category": rule.category,
            "computation_type": rule.computation_type,
            "sequence": rule.sequence,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=SalaryRuleRead.model_validate(rule), message="Salary rule added.")


@router.patch(
    "/{structure_id}/rules/{rule_id}",
    response_model=Envelope[SalaryRuleRead],
    summary="Update a salary rule",
    responses={422: {"description": "Rule configuration is invalid"}},
)
def update_rule(
    structure_id: uuid.UUID,
    rule_id: uuid.UUID,
    payload: SalaryRuleUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_RULE_UPDATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.get(structure_id)
    rule = service.get_rule(structure, rule_id)
    before = {
        "amount": str(rule.amount) if rule.amount is not None else None,
        "percentage": str(rule.percentage) if rule.percentage is not None else None,
        "formula": rule.formula,
        "sequence": rule.sequence,
        "active": rule.active,
    }

    rule = service.update_rule(rule, payload.model_dump(exclude_unset=True))

    AuditService(db).log(
        action="salary_rule.update",
        user=user,
        entity_type="SalaryRule",
        entity_id=str(rule.id),
        old_values=before,
        new_values={
            "amount": str(rule.amount) if rule.amount is not None else None,
            "percentage": str(rule.percentage) if rule.percentage is not None else None,
            "formula": rule.formula,
            "sequence": rule.sequence,
            "active": rule.active,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=SalaryRuleRead.model_validate(rule), message="Salary rule updated.")


@router.put(
    "/{structure_id}/rules/order",
    response_model=Envelope[list[SalaryRuleRead]],
    summary="Reorder salary rules",
    description=(
        "Rules execute in `sequence` order and later rules build on earlier "
        "totals, so ordering is set as one atomic operation."
    ),
)
def reorder_rules(
    structure_id: uuid.UUID,
    payload: SalaryRuleReorder,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_RULE_UPDATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.get(structure_id)
    rules = service.reorder_rules(
        structure, {item.rule_id: item.sequence for item in payload.items}
    )

    AuditService(db).log(
        action="salary_rule.reorder",
        user=user,
        entity_type="SalaryStructure",
        entity_id=str(structure_id),
        new_values={r.code: r.sequence for r in rules},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=[SalaryRuleRead.model_validate(r) for r in rules], message="Rules reordered."
    )


# ---------------------------------------------------------------------------
# Rule lifecycle - no DELETE here either. Archiving a rule deactivates it, so
# the engine stops applying it immediately; past payslips are unaffected
# because each line snapshots the rule's name, code and formula.
# ---------------------------------------------------------------------------


@router.post(
    "/{structure_id}/rules/{rule_id}/archive",
    response_model=Envelope[SalaryRuleRead],
    summary="Archive a salary rule (reversible)",
    description=(
        "Removes a rule from the structure and deactivates it, so the engine "
        "stops applying it from the next computation. Past payslips remain "
        "fully readable - each line snapshots the rule it was computed from."
    ),
)
def archive_rule(
    structure_id: uuid.UUID,
    rule_id: uuid.UUID,
    payload: ArchiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_RULE_DELETE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.get(structure_id)
    rule = service.archive_rule(
        service.get_rule(structure, rule_id), actor=user, reason=payload.reason
    )
    AuditService(db).log(
        action="salary_rule.archive",
        user=user,
        entity_type="SalaryRule",
        entity_id=str(rule_id),
        new_values={"code": rule.code, "reason": payload.reason},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=SalaryRuleRead.model_validate(rule),
        message=f"Rule {rule.code} archived. Restore at any time.",
    )


@router.post(
    "/{structure_id}/rules/{rule_id}/restore",
    response_model=Envelope[SalaryRuleRead],
    summary="Restore an archived salary rule",
    description="Reactivates the rule, so the engine applies it again.",
)
def restore_rule(
    structure_id: uuid.UUID,
    rule_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_RULE_UPDATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.get(structure_id)
    rule = service.restore_rule(service.get_rule(structure, rule_id), actor=user)
    AuditService(db).log(
        action="salary_rule.restore",
        user=user,
        entity_type="SalaryRule",
        entity_id=str(rule_id),
        new_values={"code": rule.code},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=SalaryRuleRead.model_validate(rule),
        message=f"Rule {rule.code} restored and reactivated.",
    )


@router.post(
    "/{structure_id}/rules/{rule_id}/active",
    response_model=Envelope[SalaryRuleRead],
    summary="Activate or deactivate a salary rule",
    description=(
        "Toggles whether the engine applies this rule while leaving it "
        "visible in the structure - the quickest way to test a payroll "
        "variant without editing anything."
    ),
)
def set_rule_active(
    structure_id: uuid.UUID,
    rule_id: uuid.UUID,
    payload: SetActiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_RULE_UPDATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.get(structure_id)
    rule = service.set_rule_active(
        service.get_rule(structure, rule_id), payload.is_active
    )
    AuditService(db).log(
        action="salary_rule.active_set",
        user=user,
        entity_type="SalaryRule",
        entity_id=str(rule_id),
        new_values={"code": rule.code, "active": rule.active},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    verb = "activated" if payload.is_active else "deactivated"
    return Envelope(
        data=SalaryRuleRead.model_validate(rule), message=f"Rule {rule.code} {verb}."
    )


@router.post(
    "/{structure_id}/rules/{rule_id}/duplicate",
    response_model=Envelope[SalaryRuleRead],
    status_code=status.HTTP_201_CREATED,
    summary="Duplicate a salary rule",
    description=(
        "Copies a rule within its structure, placed immediately after the "
        "original. The copy arrives INACTIVE so it cannot silently start "
        "adding to everyone's pay - activate it when it is ready."
    ),
    responses={409: {"description": "Rule code already exists in this structure"}},
)
def duplicate_rule(
    structure_id: uuid.UUID,
    rule_id: uuid.UUID,
    payload: DuplicateRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.SALARY_RULE_CREATE))],
):
    service = SalaryStructureService(db, org_id)
    structure = service.get(structure_id)
    source = service.get_rule(structure, rule_id)
    clone = service.duplicate_rule(structure, source, code=payload.code)
    AuditService(db).log(
        action="salary_rule.duplicate",
        user=user,
        entity_type="SalaryRule",
        entity_id=str(clone.id),
        new_values={"code": clone.code, "copied_from": source.code},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=SalaryRuleRead.model_validate(clone),
        message=f"Rule {clone.code} created from {source.code} (inactive).",
    )
