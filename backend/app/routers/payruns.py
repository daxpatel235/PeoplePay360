"""Payrun wizard endpoints: eligibility preview, create, compute, validate, pay."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import CurrentOrgId, CurrentUser, DbSession, require_permission
from app.core.permissions import P
from app.models.payroll import Payrun
from app.schemas.common import Envelope, Page
from app.schemas.payroll import (
    ComputeResult,
    EligibilityReason as EligibilityReasonSchema,
    EligibilityReport as EligibilityReportSchema,
    EligibleEmployee as EligibleEmployeeSchema,
    IneligibleEmployee as IneligibleEmployeeSchema,
    MarkPaidRequest,
    PayrunCreate,
    PayrunRead,
    PayslipRead,
    ValidationCheck as ValidationCheckSchema,
    ValidationReport as ValidationReportSchema,
)
from app.services.audit_service import AuditService
from app.services.eligibility_service import EligibilityReport
from app.services.payrun_service import PayrunService

router = APIRouter(prefix="/payruns", tags=["Payruns"])


def _eligibility_to_schema(report: EligibilityReport) -> EligibilityReportSchema:
    return EligibilityReportSchema(
        period_start=report.period_start,
        period_end=report.period_end,
        total_active_employees=report.total_active_employees,
        eligible=[
            EligibleEmployeeSchema(
                employee_id=e.employee.id,
                employee_code=e.employee.employee_code,
                full_name=e.employee.full_name,
                department=e.employee.department,
                contract_id=e.contract.id,
                contract_number=e.contract.contract_number,
            )
            for e in report.eligible
        ],
        ineligible=[
            IneligibleEmployeeSchema(
                employee_id=i.employee.id,
                employee_code=i.employee.employee_code,
                full_name=i.employee.full_name,
                department=i.employee.department,
                reasons=[
                    EligibilityReasonSchema(code=r.code, message=r.message) for r in i.reasons
                ],
            )
            for i in report.ineligible
        ],
    )


@router.get(
    "/eligibility",
    response_model=Envelope[EligibilityReportSchema],
    summary="Preview payroll eligibility for a period",
    description=(
        "Step 1 of the payrun wizard: screens every active employee against the "
        "period and reports, per employee, whether they can be included and why "
        "not when they cannot (missing contract, missing bank details, concurrent "
        "contracts, missing salary structure)."
    ),
)
def eligibility_preview(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYRUN_CREATE))],
    period_start: str = Query(...),
    period_end: str = Query(...),
    salary_structure_id: uuid.UUID | None = Query(None),
):
    from datetime import date as date_cls

    report = PayrunService(db, org_id).check_eligibility(
        date_cls.fromisoformat(period_start),
        date_cls.fromisoformat(period_end),
        salary_structure_id=salary_structure_id,
    )
    return Envelope(data=_eligibility_to_schema(report))


@router.get(
    "",
    response_model=Envelope[Page[PayrunRead]],
    summary="List payruns",
)
def list_payruns(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYRUN_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    status_filter: str | None = Query(None, alias="status"),
):
    items, total = PayrunService(db, org_id).list(page=page, page_size=page_size, status=status_filter)
    return Envelope(
        data=Page.build([PayrunRead.model_validate(p) for p in items], total, page, page_size)
    )


@router.post(
    "",
    response_model=Envelope[PayrunRead],
    status_code=status.HTTP_201_CREATED,
    summary="Create a draft payrun",
    description="Step 2 of the wizard: creates the DRAFT payrun shell. Call "
    "/payruns/{id}/compute next to generate payslips.",
)
def create_payrun(
    payload: PayrunCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.PAYRUN_CREATE))],
):
    service = PayrunService(db, org_id)
    payrun = service.create(
        name=payload.name,
        salary_structure_id=payload.salary_structure_id,
        period_start=payload.period_start,
        period_end=payload.period_end,
        created_by=user.id,
    )
    AuditService(db).log(
        action="payrun.create",
        user=user,
        entity_type="Payrun",
        entity_id=str(payrun.id),
        new_values={"reference": payrun.reference, "period_start": str(payrun.period_start)},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=PayrunRead.model_validate(payrun), message="Payrun created.")


@router.get(
    "/{payrun_id}",
    response_model=Envelope[PayrunRead],
    summary="Get a payrun",
)
def get_payrun(
    payrun_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYRUN_READ))],
):
    payrun = PayrunService(db, org_id).get(payrun_id)
    return Envelope(data=PayrunRead.model_validate(payrun))


@router.get(
    "/{payrun_id}/payslips",
    response_model=Envelope[list[PayslipRead]],
    summary="List a payrun's payslips",
)
def payrun_payslips(
    payrun_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYRUN_READ))],
):
    payrun = PayrunService(db, org_id).get(payrun_id)
    return Envelope(data=[PayslipRead.model_validate(s) for s in payrun.payslips])


@router.post(
    "/{payrun_id}/compute",
    response_model=Envelope[ComputeResult],
    summary="Compute payroll for every eligible employee",
    description=(
        "Step 3: generates/refreshes DRAFT payslips for each employee eligible "
        "for this period using the deterministic payroll engine. Employees who "
        "fail eligibility are skipped and listed with reasons; already-validated "
        "or paid payslips are never overwritten."
    ),
)
def compute_payrun(
    payrun_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.PAYRUN_COMPUTE))],
):
    service = PayrunService(db, org_id)
    payrun = service.get(payrun_id)
    payrun, generated, skipped = service.compute(payrun)

    AuditService(db).log(
        action="payrun.compute",
        user=user,
        entity_type="Payrun",
        entity_id=str(payrun.id),
        new_values={"generated": generated, "skipped": len(skipped)},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    return Envelope(
        data=ComputeResult(
            payrun=PayrunRead.model_validate(payrun),
            generated=generated,
            skipped=[
                IneligibleEmployeeSchema(
                    employee_id=i.employee.id,
                    employee_code=i.employee.employee_code,
                    full_name=i.employee.full_name,
                    department=i.employee.department,
                    reasons=[
                        EligibilityReasonSchema(code=r.code, message=r.message)
                        for r in i.reasons
                    ],
                )
                for i in skipped
            ],
        ),
        message=f"Computed {generated} payslip(s).",
    )


@router.get(
    "/{payrun_id}/validate",
    response_model=Envelope[ValidationReportSchema],
    summary="Dry-run validation report",
    description="Runs every validation check without changing any state, so the "
    "wizard can show a checklist before the user commits to finalizing.",
)
def dry_run_validate(
    payrun_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYRUN_VALIDATE))],
):
    service = PayrunService(db, org_id)
    payrun = service.get(payrun_id)
    report = service.validate(payrun)
    return Envelope(
        data=ValidationReportSchema(
            can_validate=report.can_validate,
            error_count=report.error_count,
            warning_count=report.warning_count,
            checks=[
                ValidationCheckSchema(
                    code=c.code,
                    severity=c.severity,
                    title=c.title,
                    message=c.message,
                    entity_type=c.entity_type,
                    entity_id=c.entity_id,
                    resolution_hint=c.resolution_hint,
                )
                for c in report.checks
            ],
        )
    )


@router.post(
    "/{payrun_id}/validate",
    response_model=Envelope[PayrunRead],
    summary="Validate and finalize a payrun",
    description=(
        "Step 4: runs the validation engine; if there are no ERROR/BLOCKER "
        "findings, finalizes the payrun and every payslip in it. Finalized "
        "payslips become immutable - future rule edits can never alter this "
        "history. Fails with PAYRUN_HAS_BLOCKING_ERRORS otherwise."
    ),
)
def validate_payrun(
    payrun_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.PAYRUN_VALIDATE))],
):
    service = PayrunService(db, org_id)
    payrun = service.get(payrun_id)
    payrun = service.finalize(payrun, validated_by=user.id)

    AuditService(db).log(
        action="payrun.validate",
        user=user,
        entity_type="Payrun",
        entity_id=str(payrun.id),
        new_values={"employee_count": payrun.employee_count, "total_net": str(payrun.total_net)},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=PayrunRead.model_validate(payrun), message="Payrun validated.")


@router.post(
    "/{payrun_id}/mark-paid",
    response_model=Envelope[PayrunRead],
    summary="Mark a validated payrun as paid",
    description=(
        "Step 5: creates a Payment record per payslip and marks the payrun PAID. "
        "This records the payroll system's intent to disburse; it never claims an "
        "actual bank transfer took place, since no live bank rail is integrated."
    ),
    responses={422: {"description": "An employee is missing bank details"}},
)
def mark_payrun_paid(
    payrun_id: uuid.UUID,
    payload: MarkPaidRequest,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.PAYRUN_PAY))],
):
    service = PayrunService(db, org_id)
    payrun = service.get(payrun_id)
    payrun, payments = service.mark_paid(
        payrun,
        paid_by=user.id,
        payment_date=payload.payment_date,
        payment_method=payload.payment_method,
        transaction_reference=payload.transaction_reference,
    )

    AuditService(db).log(
        action="payrun.mark_paid",
        user=user,
        entity_type="Payrun",
        entity_id=str(payrun.id),
        new_values={"payments_created": len(payments)},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=PayrunRead.model_validate(payrun),
        message=f"Payrun marked paid; {len(payments)} payment record(s) created.",
    )
