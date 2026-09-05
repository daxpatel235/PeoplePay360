"""Dashboard and report schemas.

Serialise the aggregates in AnalyticsService. Money stays Decimal so it
reaches the client as a string, matching every other payroll figure in the
API - the frontend parses with Number() only where it does arithmetic.
"""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class PeriodTotals(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    period: str = Field(description="Calendar month of the pay period, as YYYY-MM.")
    gross: Decimal
    net: Decimal
    deductions: Decimal
    employee_count: int


class DepartmentBreakdown(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    department: str
    headcount: int
    gross: Decimal
    net: Decimal


class LatestPayrunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    reference: str
    period_start: date
    period_end: date
    status: str
    employee_count: int
    total_gross: Decimal
    total_deductions: Decimal
    total_net: Decimal


class DashboardRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    total_employees: int
    active_employees: int
    present_today: int
    on_leave_today: int
    pending_time_off: int
    latest_payrun: LatestPayrunRead | None = None
    latest_period: PeriodTotals | None = None
    trend: list[PeriodTotals] = Field(default_factory=list)


class ReportRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    period_start: date
    period_end: date
    headcount: int
    total_gross: Decimal
    total_net: Decimal
    total_deductions: Decimal
    payslip_count: int
    trend: list[PeriodTotals] = Field(default_factory=list)
    by_department: list[DepartmentBreakdown] = Field(default_factory=list)
