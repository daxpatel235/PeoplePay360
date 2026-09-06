"""Contract endpoints - the historical employment terms payroll reads from.

Creating or activating a contract that would overlap an existing ACTIVE one
is rejected here rather than at pay-run time, so payroll always has exactly
one applicable contract per period.
"""

from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.schemas.common import Envelope, Page
from app.schemas.hr import (
    ArchiveRequest,
    ContractCreate,
    ContractRead,
    ContractTerminateRequest,
    ContractUpdate,
)
from app.services.audit_service import AuditService
from app.services.contract_service import ContractService

router = APIRouter(prefix="/contracts", tags=["Contracts"])


@router.get(
    "",
    response_model=Envelope[Page[ContractRead]],
    summary="List contracts",
    description=(
        "Paginated contract history. Filter by `employee_id` for the list "
        "opened from an Employee form, by `status`, or by `active_on` to find "
        "the contracts covering a specific date. Pass `archived=true` for the "
        "Archived tab - archived contracts are hidden here by default but are "
        "never deleted."
    ),
)
def list_contracts(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.CONTRACT_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    employee_id: uuid.UUID | None = None,
    status_filter: str | None = Query(None, alias="status"),
    active_on: date | None = None,
    archived: bool = Query(False, description="Show archived contracts instead."),
):
    items, total = ContractService(db, org_id).list(
        page=page,
        page_size=page_size,
        employee_id=employee_id,
        status=status_filter,
        active_on=active_on,
        archived=archived,
    )
    return Envelope(
        data=Page.build(
            [ContractRead.model_validate(c) for c in items], total, page, page_size
        )
    )


@router.post(
    "",
    response_model=Envelope[ContractRead],
    status_code=status.HTTP_201_CREATED,
    summary="Create a contract",
    description="`contract_number` is generated when omitted.",
    responses={
        409: {"description": "Contract number taken, or a concurrent active contract exists"}
    },
)
def create_contract(
    payload: ContractCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_CREATE))],
):
    contract = ContractService(db, org_id).create(payload.model_dump(exclude_unset=True))
    AuditService(db).log(
        action="contract.create",
        user=user,
        entity_type="Contract",
        entity_id=str(contract.id),
        new_values={
            "contract_number": contract.contract_number,
            "employee_id": str(contract.employee_id),
            "wage": str(contract.wage),
            "status": contract.status,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=ContractRead.model_validate(contract), message="Contract created.")


@router.get(
    "/{contract_id}",
    response_model=Envelope[ContractRead],
    summary="Get a contract",
)
def get_contract(
    contract_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.CONTRACT_READ))],
):
    contract = ContractService(db, org_id).get(contract_id)
    return Envelope(data=ContractRead.model_validate(contract))


@router.patch(
    "/{contract_id}",
    response_model=Envelope[ContractRead],
    summary="Update a contract",
    responses={409: {"description": "A concurrent active contract exists"}},
)
def update_contract(
    contract_id: uuid.UUID,
    payload: ContractUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_UPDATE))],
):
    service = ContractService(db, org_id)
    contract = service.get(contract_id)
    before = {
        "wage": str(contract.wage),
        "status": contract.status,
        "start_date": contract.start_date.isoformat(),
        "end_date": contract.end_date.isoformat() if contract.end_date else None,
    }

    contract = service.update(contract, payload.model_dump(exclude_unset=True))

    AuditService(db).log(
        action="contract.update",
        user=user,
        entity_type="Contract",
        entity_id=str(contract.id),
        old_values=before,
        new_values={
            "wage": str(contract.wage),
            "status": contract.status,
            "start_date": contract.start_date.isoformat(),
            "end_date": contract.end_date.isoformat() if contract.end_date else None,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=ContractRead.model_validate(contract), message="Contract updated.")


# ---------------------------------------------------------------------------
# Lifecycle actions - this API has no contract DELETE.
#
# A contract is the legal basis for every payslip issued under it, so it is
# never destroyed. Each transition below is reversible or additive, and all
# are audited.
# ---------------------------------------------------------------------------


def _contract_action(
    action: str,
    contract,
    user,
    db,
    request: Request,
    *,
    extra: dict | None = None,
):
    """Shared audit write for the contract lifecycle endpoints."""
    AuditService(db).log(
        action=action,
        user=user,
        entity_type="Contract",
        entity_id=str(contract.id),
        new_values={
            "contract_number": contract.contract_number,
            "status": contract.status,
            **(extra or {}),
        },
        ip_address=request.client.host if request.client else None,
    )


@router.post(
    "/{contract_id}/archive",
    response_model=Envelope[ContractRead],
    summary="Archive a contract (reversible)",
    description=(
        "Hides a closed contract from the active list without destroying it. "
        "Payslips issued under it keep resolving. Refused while the contract "
        "is ACTIVE - terminate or cancel it first."
    ),
    responses={409: {"description": "Contract is still active"}},
)
def archive_contract(
    contract_id: uuid.UUID,
    payload: ArchiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_DELETE))],
):
    service = ContractService(db, org_id)
    contract = service.archive(service.get(contract_id), actor=user, reason=payload.reason)
    _contract_action("contract.archive", contract, user, db, request,
                     extra={"reason": payload.reason})
    db.commit()
    return Envelope(
        data=ContractRead.model_validate(contract),
        message=f"Contract {contract.contract_number} archived. Restore at any time.",
    )


@router.post(
    "/{contract_id}/restore",
    response_model=Envelope[ContractRead],
    summary="Restore an archived contract",
)
def restore_contract(
    contract_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_UPDATE))],
):
    service = ContractService(db, org_id)
    contract = service.restore(service.get(contract_id), actor=user)
    _contract_action("contract.restore", contract, user, db, request)
    db.commit()
    return Envelope(
        data=ContractRead.model_validate(contract),
        message=f"Contract {contract.contract_number} restored.",
    )


@router.post(
    "/{contract_id}/activate",
    response_model=Envelope[ContractRead],
    summary="Activate a draft contract",
    description=(
        "Promotes a DRAFT contract to ACTIVE. Refused if it would overlap "
        "another active contract for the same employee, which would make "
        "payroll for that period undecidable."
    ),
    responses={409: {"description": "Already active, or overlaps another active contract"}},
)
def activate_contract(
    contract_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_UPDATE))],
):
    service = ContractService(db, org_id)
    contract = service.activate(service.get(contract_id))
    _contract_action("contract.activate", contract, user, db, request)
    db.commit()
    return Envelope(
        data=ContractRead.model_validate(contract),
        message=f"Contract {contract.contract_number} is now active.",
    )


@router.post(
    "/{contract_id}/terminate",
    response_model=Envelope[ContractRead],
    summary="Terminate a contract early",
    description=(
        "Closes an active contract on the effective date. Payslips already "
        "issued under it are kept - this is the correct action when payroll "
        "has run."
    ),
    responses={409: {"description": "Contract is already closed"}},
)
def terminate_contract(
    contract_id: uuid.UUID,
    payload: ContractTerminateRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_UPDATE))],
):
    service = ContractService(db, org_id)
    contract = service.terminate(
        service.get(contract_id), end_date=payload.end_date, reason=payload.reason
    )
    _contract_action("contract.terminate", contract, user, db, request,
                     extra={"end_date": str(contract.end_date), "reason": payload.reason})
    db.commit()
    return Envelope(
        data=ContractRead.model_validate(contract),
        message=f"Contract {contract.contract_number} terminated.",
    )


@router.post(
    "/{contract_id}/cancel",
    response_model=Envelope[ContractRead],
    summary="Cancel a contract that never took effect",
    description=(
        "Voids a contract issued in error. Refused once payroll has run "
        "against it - terminate it instead, so the history stays coherent."
    ),
    responses={409: {"description": "Contract has payroll history, or is already closed"}},
)
def cancel_contract(
    contract_id: uuid.UUID,
    payload: ArchiveRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_UPDATE))],
):
    service = ContractService(db, org_id)
    contract = service.cancel(service.get(contract_id), reason=payload.reason)
    _contract_action("contract.cancel", contract, user, db, request,
                     extra={"reason": payload.reason})
    db.commit()
    return Envelope(
        data=ContractRead.model_validate(contract),
        message=f"Contract {contract.contract_number} cancelled.",
    )


@router.post(
    "/{contract_id}/duplicate",
    response_model=Envelope[ContractRead],
    status_code=status.HTTP_201_CREATED,
    summary="Duplicate a contract as a new draft",
    description=(
        "Copies every term onto a new DRAFT contract with a fresh number - "
        "the starting point for a renewal or a similar hire. Always a draft, "
        "so a copy can never silently become a second active contract."
    ),
)
def duplicate_contract(
    contract_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_CREATE))],
):
    service = ContractService(db, org_id)
    source = service.get(contract_id)
    clone = service.duplicate(source)
    AuditService(db).log(
        action="contract.duplicate",
        user=user,
        entity_type="Contract",
        entity_id=str(clone.id),
        new_values={
            "contract_number": clone.contract_number,
            "copied_from": source.contract_number,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=ContractRead.model_validate(clone),
        message=f"Draft contract {clone.contract_number} created from "
        f"{source.contract_number}.",
    )
