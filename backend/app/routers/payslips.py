"""The dedicated Payslips list and the Payment records behind a paid payrun.

Payslips are reachable from their parent Payrun (see app.routers.payruns) or
from here, independently of any one run - the view a payroll officer uses to
find "this employee's March payslip" without knowing which batch produced it.

Payments are the disbursement records created by marking a payrun paid. They
are readable here, and their settlement status is updatable, so an officer
can reconcile a bank transaction reference against the run.
"""

from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request

from app.core.dependencies import (
    CurrentOrgId,
    CurrentUser,
    DbSession,
    assert_can_access_employee,
    require_permission,
)
from app.core.permissions import P
from app.schemas.common import Envelope, Page
from app.schemas.payroll import PaymentRead, PaymentUpdate, PayslipRead
from app.services.audit_service import AuditService
from app.services.payment_service import PaymentService
from app.services.payslip_service import PayslipService

router = APIRouter(tags=["Payslips & Payments"])


# --------------------------------------------------------------------------
# Payslips
# --------------------------------------------------------------------------


@router.get(
    "/payslips",
    response_model=Envelope[Page[PayslipRead]],
    summary="List payslips",
    description=(
        "Filterable by `employee_id`, `payrun_id`, `status` and period bounds. "
        "Each payslip carries its own salary-rule breakdown."
    ),
)
def list_payslips(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYSLIP_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    employee_id: uuid.UUID | None = None,
    payrun_id: uuid.UUID | None = None,
    status_filter: str | None = Query(None, alias="status"),
    period_start: date | None = None,
    period_end: date | None = None,
):
    items, total = PayslipService(db, org_id).list(
        page=page,
        page_size=page_size,
        employee_id=employee_id,
        payrun_id=payrun_id,
        status=status_filter,
        period_start=period_start,
        period_end=period_end,
    )
    return Envelope(
        data=Page.build(
            [PayslipRead.model_validate(p) for p in items], total, page, page_size
        )
    )


@router.get(
    "/payslips/{payslip_id}",
    response_model=Envelope[PayslipRead],
    summary="Get a payslip",
    description=(
        "Employees may read their own payslips; payroll roles may read any. "
        "Includes the full salary computation breakdown."
    ),
)
def get_payslip(
    payslip_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    user: CurrentUser,
):
    payslip = PayslipService(db, org_id).get(payslip_id)
    assert_can_access_employee(user, payslip.employee_id)
    return Envelope(data=PayslipRead.model_validate(payslip))


# --------------------------------------------------------------------------
# Payments
# --------------------------------------------------------------------------


@router.get(
    "/payments",
    response_model=Envelope[Page[PaymentRead]],
    summary="List payment records",
    description=(
        "Disbursement records created when a payrun is marked paid. These "
        "reflect the payroll system's record of intended payment; no live "
        "bank rail is integrated."
    ),
)
def list_payments(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYMENT_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    employee_id: uuid.UUID | None = None,
    payrun_id: uuid.UUID | None = None,
    status_filter: str | None = Query(None, alias="status"),
):
    items, total = PaymentService(db, org_id).list(
        page=page,
        page_size=page_size,
        employee_id=employee_id,
        payrun_id=payrun_id,
        status=status_filter,
    )
    return Envelope(
        data=Page.build(
            [PaymentRead.model_validate(p) for p in items], total, page, page_size
        )
    )


@router.patch(
    "/payments/{payment_id}",
    response_model=Envelope[PaymentRead],
    summary="Update a payment's settlement status",
    description=(
        "Records the real-world outcome of a disbursement - marking it PAID "
        "once the bank confirms, or FAILED with a note. Amount, employee and "
        "payslip are immutable: a payment must always match the payslip that "
        "produced it."
    ),
)
def update_payment(
    payment_id: uuid.UUID,
    payload: PaymentUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.PAYMENT_UPDATE))],
):
    service = PaymentService(db, org_id)
    payment = service.get(payment_id)
    before = {
        "status": payment.status,
        "transaction_reference": payment.transaction_reference,
        "payment_date": payment.payment_date.isoformat() if payment.payment_date else None,
    }

    payment = service.update(payment, payload.model_dump(exclude_unset=True))

    AuditService(db).log(
        action="payment.update",
        user=user,
        entity_type="Payment",
        entity_id=str(payment.id),
        old_values=before,
        new_values={
            "status": payment.status,
            "transaction_reference": payment.transaction_reference,
            "payment_date": (
                payment.payment_date.isoformat() if payment.payment_date else None
            ),
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=PaymentRead.model_validate(payment), message="Payment updated.")
