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

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile
from fastapi.responses import Response

from app.core.dependencies import (
    CurrentOrgId,
    CurrentUser,
    DbSession,
    assert_can_access_employee,
    require_permission,
)
from app.core.permissions import P
from app.models.auth import Organization
from app.schemas.common import Envelope, Page
from app.schemas.payroll import (
    PaymentImportResult,
    PaymentRead,
    PaymentUpdate,
    PayslipRead,
)
from app.services.audit_service import AuditService
from app.services.payment_service import PaymentService
from app.services.payslip_document_service import (
    PayslipDocumentService,
    safe_filename,
)
from app.services.payslip_service import PayslipService

# Browsers must save these rather than render them inline, and the filename
# has to survive the trip - hence an explicit Content-Disposition on each.
def _attachment(content: bytes, filename: str, media_type: str) -> Response:
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            # The fetch() client reads the filename back off this header, and
            # cross-origin XHR cannot see it unless it is explicitly exposed.
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )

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


# Declared before /payslips/{payslip_id}: FastAPI matches routes in order,
# so a literal path registered after the UUID parameter would never be
# reached - "export.csv" would be parsed as a payslip id and 422.
@router.get(
    "/payslips/export.csv",
    summary="Export the filtered payslip list as CSV",
    description=(
        "The same filters as the list endpoint, rendered as a spreadsheet for "
        "reconciliation. Requires payslip:read, so it is a payroll-role "
        "export - a self-service user exports their own payslips as PDFs "
        "instead."
    ),
    response_class=Response,
    responses={200: {"content": {"text/csv": {}}, "description": "CSV file"}},
)
def export_payslips_csv(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYSLIP_READ))],
    employee_id: uuid.UUID | None = None,
    payrun_id: uuid.UUID | None = None,
    status_filter: str | None = Query(None, alias="status"),
    period_start: date | None = None,
    period_end: date | None = None,
):
    # page_size is capped at 200 on the list endpoint for UI paging; an
    # export must cover the whole filtered set, so it pages through instead.
    service = PayslipService(db, org_id)
    collected: list = []
    page = 1
    while True:
        items, total = service.list(
            page=page, page_size=200, employee_id=employee_id,
            payrun_id=payrun_id, status=status_filter,
            period_start=period_start, period_end=period_end,
        )
        collected.extend(items)
        if len(collected) >= total or not items:
            break
        page += 1

    csv_bytes = PayslipDocumentService().render_csv(collected)
    stamp = date.today().isoformat()
    return _attachment(csv_bytes, f"payslips-{stamp}.csv", "text/csv; charset=utf-8")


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


@router.get(
    "/payslips/{payslip_id}/pdf",
    summary="Download a payslip as a printable PDF",
    description=(
        "Available to every role: an employee may download their own payslip, "
        "and payroll roles may download anyone's - the same ownership rule "
        "the JSON endpoint uses. The PDF is rendered from the payslip's "
        "stored figures and rule snapshots, so it never recomputes pay."
    ),
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}, "description": "PDF file"}},
)
def download_payslip_pdf(
    payslip_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    user: CurrentUser,
):
    payslip = PayslipService(db, org_id).get(payslip_id)
    assert_can_access_employee(user, payslip.employee_id)
    organization = db.get(Organization, org_id)
    pdf = PayslipDocumentService(organization).render_pdf(payslip)
    return _attachment(pdf, safe_filename(payslip), "application/pdf")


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


@router.get(
    "/payments/template.csv",
    summary="Download CSV template for payment disbursements",
    description="Returns a pre-formatted CSV template file with sample payment rows.",
    responses={200: {"content": {"text/csv": {}}, "description": "CSV template file"}},
)
def get_payment_template_csv(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYMENT_READ))],
):
    service = PaymentService(db, org_id)
    csv_bytes = service.generate_template_csv()
    return _attachment(csv_bytes, "payment-import-template.csv", "text/csv; charset=utf-8")


@router.post(
    "/payments/import-csv",
    response_model=Envelope[PaymentImportResult],
    summary="Import payment disbursement records via CSV",
    description=(
        "Imports a CSV file containing payment settlements and payout records. "
        "Allows HR Payroll Managers and Admins to update payment statuses, "
        "transaction references (e.g. UTRs), payment dates, or record new payments."
    ),
)
async def import_payments_csv(
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.PAYMENT_UPDATE))],
    request: Request,
    file: UploadFile = File(...),
    dry_run: bool = Query(False, description="If true, validate without committing changes"),
):
    service = PaymentService(db, org_id)
    content_bytes = await file.read()
    try:
        content_str = content_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        content_str = content_bytes.decode("latin-1", errors="replace")

    client_ip = request.client.host if request.client else None
    result = service.import_csv(
        content_str,
        dry_run=dry_run,
        actor_user=user,
        ip_address=client_ip,
    )
    msg = (
        f"Validation preview complete: {result.successful_count} valid, {result.failed_count} error(s)."
        if dry_run
        else f"Import complete: {result.successful_count} payment record(s) processed ({result.created_count} created, {result.updated_count} updated), {result.failed_count} error(s)."
    )
    return Envelope(data=result, message=msg)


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
