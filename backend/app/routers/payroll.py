"""Payroll explainability, simulation and anomaly detection.

Not a CRUD resource of its own - these endpoints answer "why" and "what if"
about payroll that already exists (or hypothetically could), on top of the
payslip/payrun data owned by the other routers.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import (
    CurrentOrgId,
    CurrentUser,
    DbSession,
    assert_can_access_employee,
    require_permission,
)
from app.core.permissions import P
from app.schemas.common import Envelope
from app.schemas.payroll import AnomalyRead, SimulateRequest, SimulateResult
from app.services.anomaly_service import PayrollAnomalyService
from app.services.payslip_service import PayslipService
from app.services.simulator_service import SimulatorService

router = APIRouter(prefix="/payroll", tags=["Payroll"])


@router.get(
    "/payslips/{payslip_id}/calculation",
    response_model=Envelope[dict],
    summary="Explain how a payslip's numbers were produced",
    description=(
        "Returns every salary rule line with its computation type, base amount, "
        "percentage/formula and plain-language explanation, from the immutable "
        "snapshot recorded when the payslip was computed - answers 'why did this "
        "employee receive this net salary' without recomputing anything."
    ),
)
def explain_payslip(
    payslip_id: uuid.UUID, db: DbSession, org_id: CurrentOrgId, user: CurrentUser
):
    service = PayslipService(db, org_id)
    payslip = service.get(payslip_id)
    assert_can_access_employee(user, payslip.employee_id)
    return Envelope(data=service.explain(payslip))


@router.post(
    "/simulate",
    response_model=Envelope[SimulateResult],
    summary="Non-destructive payroll simulation",
    description=(
        "Runs the real payroll engine against a hypothetical wage, salary "
        "structure or rule amount override and returns baseline vs. simulated "
        "results side by side. Never writes a payslip, never touches a payrun, "
        "never mutates persisted salary configuration."
    ),
)
def simulate_payroll(
    payload: SimulateRequest,
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.PAYROLL_SIMULATE))],
):
    result = SimulatorService(db, org_id).simulate(
        payload.employee_id,
        payload.period_start,
        payload.period_end,
        override_wage=payload.override_wage,
        override_structure_id=payload.override_structure_id,
        override_rule_amounts=(
            {k.upper(): v for k, v in payload.override_rule_amounts.items()}
            if payload.override_rule_amounts
            else None
        ),
    )
    # Belt-and-suspenders: a simulation must never leave pending writes even if
    # a caller upstream forgets and later commits the request-scoped session.
    db.rollback()
    return Envelope(data=SimulateResult(**result))


@router.get(
    "/anomalies",
    response_model=Envelope[list[AnomalyRead]],
    summary="Detect payroll anomalies",
    description=(
        "Deterministic, rule-based checks (net salary swings vs. trailing "
        "average, excessive overtime, unexplained attendance gaps, zero "
        "deductions on material gross pay) over persisted payslip data. Flags "
        "for human review only - never changes eligibility, approval or amounts."
    ),
)
def payroll_anomalies(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.REPORT_READ))],
    payrun_id: uuid.UUID | None = Query(None),
    period_start: str | None = Query(None),
    period_end: str | None = Query(None),
):
    service = PayrollAnomalyService(db, org_id)
    if payrun_id is not None:
        anomalies = service.scan_payrun(payrun_id)
    elif period_start and period_end:
        from datetime import date as date_cls

        anomalies = service.scan_period(
            date_cls.fromisoformat(period_start), date_cls.fromisoformat(period_end)
        )
    else:
        anomalies = []

    return Envelope(
        data=[
            AnomalyRead(
                code=a.code,
                severity=a.severity,
                employee_id=uuid.UUID(a.employee_id),
                employee_code=a.employee_code,
                full_name=a.full_name,
                message=a.message,
                details=a.details,
            )
            for a in anomalies
        ]
    )
