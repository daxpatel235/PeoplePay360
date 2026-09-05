"""Deterministic, rule-based payroll anomaly detection.

Every check here is an explicit statistical/business rule over real
persisted data - no AI/ML model decides salary, eligibility or amounts.
This only flags patterns for a human (HR Payroll Manager) to review.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.tenancy import scoped
from app.models.enums import PayslipStatus, Severity
from app.models.hr import Employee
from app.models.payroll import Payslip

ZERO = Decimal("0")


@dataclass
class Anomaly:
    code: str
    severity: Severity
    employee_id: str
    employee_code: str
    full_name: str
    message: str
    details: dict[str, Any] = field(default_factory=dict)


class PayrollAnomalyService:
    """Flags payslips that look statistically or structurally unusual."""

    # Net salary swings larger than this ratio vs. the employee's own trailing
    # average trigger a review flag.
    SWING_THRESHOLD = Decimal("0.30")
    OVERTIME_HOURS_THRESHOLD = Decimal("60")

    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    def scan_payrun(self, payrun_id) -> list[Anomaly]:
        stmt = scoped(select(Payslip), Payslip, self.organization_id).where(
            Payslip.payrun_id == payrun_id
        )
        slips = list(self.db.execute(stmt).scalars().all())
        anomalies: list[Anomaly] = []
        for slip in slips:
            anomalies.extend(self._check_payslip(slip))
        return anomalies

    def scan_period(self, period_start: date, period_end: date) -> list[Anomaly]:
        stmt = (
            scoped(select(Payslip), Payslip, self.organization_id)
            .where(Payslip.period_start == period_start)
            .where(Payslip.period_end == period_end)
        )
        slips = list(self.db.execute(stmt).scalars().all())
        anomalies: list[Anomaly] = []
        for slip in slips:
            anomalies.extend(self._check_payslip(slip))
        return anomalies

    # -- internals ---------------------------------------------------------

    def _check_payslip(self, slip: Payslip) -> list[Anomaly]:
        employee: Employee | None = slip.employee
        if employee is None or slip.status == PayslipStatus.CANCELLED:
            return []

        label = employee.full_name
        code_ = employee.employee_code
        found: list[Anomaly] = []

        # 1. Large swing vs. this employee's own trailing history.
        history = self._trailing_net_average(slip)
        if history is not None and history > ZERO:
            swing = abs(Decimal(slip.net_salary) - history) / history
            if swing >= self.SWING_THRESHOLD:
                direction = "higher" if slip.net_salary > history else "lower"
                found.append(
                    Anomaly(
                        code="NET_SALARY_SWING",
                        severity=Severity.WARNING,
                        employee_id=str(employee.id),
                        employee_code=code_,
                        full_name=label,
                        message=(
                            f"{label}'s net salary ({slip.net_salary}) is "
                            f"{(swing * 100):.0f}% {direction} than their trailing "
                            f"average ({history})."
                        ),
                        details={
                            "current_net": str(slip.net_salary),
                            "trailing_average_net": str(history),
                            "swing_ratio": str(swing.quantize(Decimal('0.0001'))),
                        },
                    )
                )

        # 2. Abnormal overtime.
        if Decimal(slip.overtime_hours) >= self.OVERTIME_HOURS_THRESHOLD:
            found.append(
                Anomaly(
                    code="EXCESSIVE_OVERTIME",
                    severity=Severity.WARNING,
                    employee_id=str(employee.id),
                    employee_code=code_,
                    full_name=label,
                    message=(
                        f"{label} logged {slip.overtime_hours} overtime hours this "
                        "period, well above the typical range."
                    ),
                    details={"overtime_hours": str(slip.overtime_hours)},
                )
            )

        # 3. Worked days far below scheduled working days without any
        # recorded leave explaining the gap.
        working_days = Decimal(slip.working_days)
        worked_days = Decimal(slip.worked_days)
        leave_days = Decimal(slip.leave_days)
        if working_days > ZERO:
            unexplained_gap = working_days - worked_days - leave_days
            if unexplained_gap >= Decimal("3"):
                found.append(
                    Anomaly(
                        code="UNEXPLAINED_ATTENDANCE_GAP",
                        severity=Severity.ERROR,
                        employee_id=str(employee.id),
                        employee_code=code_,
                        full_name=label,
                        message=(
                            f"{label} has {unexplained_gap} working day(s) that are "
                            "neither worked nor covered by approved leave."
                        ),
                        details={
                            "working_days": str(working_days),
                            "worked_days": str(worked_days),
                            "leave_days": str(leave_days),
                        },
                    )
                )

        # 4. Zero deductions on a materially positive gross - often a
        # misconfigured or accidentally-deactivated statutory rule.
        if Decimal(slip.gross_salary) > Decimal("10000") and Decimal(slip.total_deductions) == ZERO:
            found.append(
                Anomaly(
                    code="ZERO_DEDUCTIONS",
                    severity=Severity.WARNING,
                    employee_id=str(employee.id),
                    employee_code=code_,
                    full_name=label,
                    message=(
                        f"{label} has a gross salary of {slip.gross_salary} but zero "
                        "total deductions. Verify statutory rules are active."
                    ),
                    details={"gross_salary": str(slip.gross_salary)},
                )
            )

        return found

    def _trailing_net_average(self, slip: Payslip) -> Decimal | None:
        stmt = (
            select(Payslip)
            .where(Payslip.employee_id == slip.employee_id)
            .where(Payslip.id != slip.id)
            .where(Payslip.status.in_((PayslipStatus.VALIDATED, PayslipStatus.PAID)))
            .where(Payslip.period_end < slip.period_start)
            .order_by(Payslip.period_end.desc())
            .limit(3)
        )
        prior = list(self.db.execute(stmt).scalars().all())
        if not prior:
            return None
        total = sum((Decimal(p.net_salary) for p in prior), ZERO)
        return (total / Decimal(len(prior))).quantize(Decimal("0.01"))
