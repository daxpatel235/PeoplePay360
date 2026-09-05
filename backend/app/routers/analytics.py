"""Dashboard and reporting endpoints.

Read-only aggregates over employees, attendance, time off and payslips.
These back the two permissions that previously had no route of their own
(P.DASHBOARD_READ, P.REPORT_READ), so the dashboard and reports screens read
real organisation data instead of static figures.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.exceptions import ValidationError
from app.core.permissions import P
from app.schemas.analytics import DashboardRead, ReportRead
from app.schemas.common import Envelope
from app.services.analytics_service import AnalyticsService

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get(
    "/dashboard",
    response_model=Envelope[DashboardRead],
    summary="Workforce and payroll overview",
    description=(
        "Headcount, today's attendance and leave, the pending approval count, "
        "the most recent payrun and a payroll trend by month. Trend months with "
        "no processed payroll are omitted rather than reported as zero."
    ),
)
def get_dashboard(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.DASHBOARD_READ))],
    months: int = Query(6, ge=1, le=24, description="Trend length, in months."),
):
    summary = AnalyticsService(db, org_id).dashboard(months=months)
    return Envelope(data=DashboardRead.model_validate(summary))


@router.get(
    "/reports",
    response_model=Envelope[ReportRead],
    summary="Payroll cost and workforce distribution",
    description=(
        "Payroll totals for the requested window plus a per-department "
        "breakdown of headcount and cost. Only validated and paid payslips are "
        "counted: a draft or cancelled payslip is not a real cost."
    ),
    responses={422: {"description": "period_end is before period_start"}},
)
def get_reports(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.REPORT_READ))],
    period_start: date | None = Query(
        None, description="Defaults to the first day of the current year."
    ),
    period_end: date | None = Query(None, description="Defaults to today."),
    months: int = Query(6, ge=1, le=24, description="Trend length, in months."),
):
    end = period_end or date.today()
    start = period_start or date(end.year, 1, 1)
    if end < start:
        raise ValidationError("period_end must not be before period_start.")

    summary = AnalyticsService(db, org_id).report(
        period_start=start, period_end=end, months=months
    )
    return Envelope(data=ReportRead.model_validate(summary))
