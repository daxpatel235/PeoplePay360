"""Dashboard and report aggregates.

Read-only roll-ups over data the other services own: headcount, today's
attendance and leave, payroll totals per period, and cost by department.
Nothing here computes payroll - it only sums payslips that PayslipService
already produced, so a figure shown on the dashboard can always be traced
back to a specific payslip.

Backs P.DASHBOARD_READ and P.REPORT_READ, which had no endpoint before.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.tenancy import scoped
from app.models.enums import (
    AttendanceStatus,
    EmployeeStatus,
    PayrunStatus,
    PayslipStatus,
    TimeOffStatus,
)
from app.models.hr import Attendance, Employee, TimeOffRequest
from app.models.payroll import Payrun, Payslip

ZERO = Decimal("0")

# Payslips in these states never count toward reported payroll cost: a
# cancelled slip was withdrawn, and a draft has not been validated by anyone.
_COUNTED_PAYSLIP_STATES = (
    PayslipStatus.VALIDATED,
    PayslipStatus.PAID,
)


@dataclass
class PeriodTotals:
    """One month of payroll, as recorded on payslips."""

    period: str
    gross: Decimal = ZERO
    net: Decimal = ZERO
    deductions: Decimal = ZERO
    employee_count: int = 0


@dataclass
class DepartmentBreakdown:
    department: str
    headcount: int = 0
    gross: Decimal = ZERO
    net: Decimal = ZERO


@dataclass
class DashboardSummary:
    total_employees: int
    active_employees: int
    present_today: int
    on_leave_today: int
    pending_time_off: int
    latest_payrun: Payrun | None
    latest_period: PeriodTotals | None
    trend: list[PeriodTotals] = field(default_factory=list)


@dataclass
class ReportSummary:
    period_start: date
    period_end: date
    headcount: int
    total_gross: Decimal
    total_net: Decimal
    total_deductions: Decimal
    payslip_count: int
    trend: list[PeriodTotals] = field(default_factory=list)
    by_department: list[DepartmentBreakdown] = field(default_factory=list)


class AnalyticsService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    # -- dashboard -----------------------------------------------------------

    def dashboard(self, *, today: date | None = None, months: int = 6) -> DashboardSummary:
        today = today or date.today()

        total_employees = self._scalar(
            scoped(select(func.count(Employee.id)), Employee, self.organization_id)
        )
        active_employees = self._scalar(
            scoped(select(func.count(Employee.id)), Employee, self.organization_id).where(
                Employee.status == EmployeeStatus.ACTIVE
            )
        )

        present_today = self._scalar(
            scoped(select(func.count(Attendance.id)), Attendance, self.organization_id)
            .where(Attendance.date == today)
            # Every state that means the employee actually worked today.
            # ABSENT and MISSING_CHECKOUT are excluded: the former did not
            # attend, the latter has no verified presence to count.
            .where(
                Attendance.status.in_(
                    (
                        AttendanceStatus.PRESENT,
                        AttendanceStatus.LATE,
                        AttendanceStatus.HALF_DAY,
                        AttendanceStatus.OVERTIME,
                        AttendanceStatus.CORRECTED,
                    )
                )
            )
        )

        # Leave is counted from approved requests spanning today rather than
        # from Employee.status: an employee on a two-day leave is still ACTIVE.
        on_leave_today = self._scalar(
            select(func.count(TimeOffRequest.id))
            .join(Employee, TimeOffRequest.employee_id == Employee.id)
            .where(Employee.organization_id == self.organization_id)
            .where(TimeOffRequest.status == TimeOffStatus.APPROVED)
            .where(TimeOffRequest.start_date <= today)
            .where(TimeOffRequest.end_date >= today)
        )

        pending_time_off = self._scalar(
            select(func.count(TimeOffRequest.id))
            .join(Employee, TimeOffRequest.employee_id == Employee.id)
            .where(Employee.organization_id == self.organization_id)
            .where(TimeOffRequest.status == TimeOffStatus.SUBMITTED)
        )

        latest_payrun = self.db.execute(
            scoped(select(Payrun), Payrun, self.organization_id)
            .where(Payrun.status != PayrunStatus.CANCELLED)
            .order_by(Payrun.period_end.desc(), Payrun.created_at.desc())
            .limit(1)
        ).scalars().first()

        trend = self.payroll_trend(months=months, until=today)

        return DashboardSummary(
            total_employees=total_employees,
            active_employees=active_employees,
            present_today=present_today,
            on_leave_today=on_leave_today,
            pending_time_off=pending_time_off,
            latest_payrun=latest_payrun,
            latest_period=trend[-1] if trend else None,
            trend=trend,
        )

    # -- reports -------------------------------------------------------------

    def report(
        self, *, period_start: date, period_end: date, months: int = 6
    ) -> ReportSummary:
        rows = self.db.execute(
            self._counted_payslips()
            .with_only_columns(
                func.count(Payslip.id),
                func.coalesce(func.sum(Payslip.gross_salary), 0),
                func.coalesce(func.sum(Payslip.net_salary), 0),
                func.coalesce(func.sum(Payslip.total_deductions), 0),
            )
            .where(Payslip.period_start >= period_start)
            .where(Payslip.period_end <= period_end)
        ).one()

        headcount = self._scalar(
            scoped(select(func.count(Employee.id)), Employee, self.organization_id).where(
                Employee.status == EmployeeStatus.ACTIVE
            )
        )

        return ReportSummary(
            period_start=period_start,
            period_end=period_end,
            headcount=headcount,
            payslip_count=int(rows[0] or 0),
            total_gross=Decimal(rows[1] or 0),
            total_net=Decimal(rows[2] or 0),
            total_deductions=Decimal(rows[3] or 0),
            trend=self.payroll_trend(months=months, until=period_end),
            by_department=self.by_department(
                period_start=period_start, period_end=period_end
            ),
        )

    def by_department(
        self, *, period_start: date, period_end: date
    ) -> list[DepartmentBreakdown]:
        """Headcount and payroll cost grouped by department.

        Headcount comes from active employees and payroll from the period's
        payslips, so a department that had no payrun this period still shows
        its people (with zero cost) rather than disappearing from the report.
        """
        breakdown: dict[str, DepartmentBreakdown] = {}

        head_rows = self.db.execute(
            scoped(
                select(Employee.department, func.count(Employee.id)),
                Employee,
                self.organization_id,
            )
            .where(Employee.status == EmployeeStatus.ACTIVE)
            .group_by(Employee.department)
        ).all()
        for department, count in head_rows:
            breakdown[department] = DepartmentBreakdown(
                department=department, headcount=int(count or 0)
            )

        cost_rows = self.db.execute(
            self._counted_payslips()
            .with_only_columns(
                Employee.department,
                func.coalesce(func.sum(Payslip.gross_salary), 0),
                func.coalesce(func.sum(Payslip.net_salary), 0),
            )
            .join(Employee, Payslip.employee_id == Employee.id)
            .where(Payslip.period_start >= period_start)
            .where(Payslip.period_end <= period_end)
            .group_by(Employee.department)
        ).all()
        for department, gross, net in cost_rows:
            entry = breakdown.setdefault(
                department, DepartmentBreakdown(department=department)
            )
            entry.gross = Decimal(gross or 0)
            entry.net = Decimal(net or 0)

        return sorted(breakdown.values(), key=lambda d: d.department)

    def payroll_trend(self, *, months: int = 6, until: date | None = None) -> list[PeriodTotals]:
        """Payroll totals per calendar month, oldest first.

        Grouped by the payslip period's year-month. Months with no payroll are
        omitted rather than zero-filled - an empty month means no payrun was
        processed, which is different from a payrun that totalled zero.
        """
        until = until or date.today()

        # strftime is the portable grouping key across SQLite and Postgres here;
        # both accept '%Y-%m' with this signature.
        period = func.strftime("%Y-%m", Payslip.period_end)
        rows = self.db.execute(
            self._counted_payslips()
            .with_only_columns(
                period.label("period"),
                func.coalesce(func.sum(Payslip.gross_salary), 0),
                func.coalesce(func.sum(Payslip.net_salary), 0),
                func.coalesce(func.sum(Payslip.total_deductions), 0),
                func.count(Payslip.id),
            )
            .where(Payslip.period_end <= until)
            .group_by(period)
            .order_by(period.desc())
            .limit(months)
        ).all()

        return [
            PeriodTotals(
                period=row[0],
                gross=Decimal(row[1] or 0),
                net=Decimal(row[2] or 0),
                deductions=Decimal(row[3] or 0),
                employee_count=int(row[4] or 0),
            )
            for row in reversed(rows)
        ]

    # -- internals -----------------------------------------------------------

    def _counted_payslips(self):
        return scoped(select(Payslip), Payslip, self.organization_id).where(
            Payslip.status.in_(_COUNTED_PAYSLIP_STATES)
        )

    def _scalar(self, stmt) -> int:
        return int(self.db.execute(stmt).scalar_one() or 0)
