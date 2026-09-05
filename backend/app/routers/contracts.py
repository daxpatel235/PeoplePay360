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
from app.schemas.hr import ContractCreate, ContractRead, ContractUpdate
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
        "the contracts covering a specific date."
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
):
    items, total = ContractService(db, org_id).list(
        page=page,
        page_size=page_size,
        employee_id=employee_id,
        status=status_filter,
        active_on=active_on,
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


@router.delete(
    "/{contract_id}",
    response_model=Envelope[dict],
    summary="Delete a contract",
    description="Refused when the contract is referenced by payroll history.",
    responses={409: {"description": "Contract has payroll history"}},
)
def delete_contract(
    contract_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.CONTRACT_DELETE))],
):
    service = ContractService(db, org_id)
    contract = service.get(contract_id)
    snapshot = {
        "contract_number": contract.contract_number,
        "employee_id": str(contract.employee_id),
    }
    service.delete(contract)

    AuditService(db).log(
        action="contract.delete",
        user=user,
        entity_type="Contract",
        entity_id=str(contract_id),
        old_values=snapshot,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data={"deleted": True}, message="Contract deleted.")
