"""Validates a computed payrun before it can be finalized.

Every check is structured (code, severity, title, message, entity,
resolution hint) so the frontend can render an actionable checklist
instead of a single pass/fail flag. BLOCKER/ERROR severities prevent
validation; WARNING/INFO are surfaced but do not block.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models.enums import PayslipStatus, Severity
from app.models.payroll import Payrun, Payslip
from app.services.contract_resolver import ContractResolver

ZERO = Decimal("0")


@dataclass
class ValidationCheck:
    code: str
    severity: Severity
    title: str
    message: str
    entity_type: str | None = None
    entity_id: str | None = None
    resolution_hint: str | None = None


@dataclass
class ValidationReport:
    checks: list[ValidationCheck] = field(default_factory=list)

    @property
    def error_count(self) -> int:
        return sum(1 for c in self.checks if c.severity in (Severity.ERROR, Severity.BLOCKER))

    @property
    def warning_count(self) -> int:
        return sum(1 for c in self.checks if c.severity == Severity.WARNING)

    @property
    def can_validate(self) -> bool:
        return self.error_count == 0


class PayrollValidationEngine:
    """Runs structural and business checks against a payrun's payslips."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.resolver = ContractResolver(db)

    def validate(self, payrun: Payrun) -> ValidationReport:
        report = ValidationReport()

        if not payrun.payslips:
            report.checks.append(
                ValidationCheck(
                    code="NO_PAYSLIPS",
                    severity=Severity.BLOCKER,
                    title="No payslips generated",
                    message="This payrun has no payslips. Compute it before validating.",
                    resolution_hint="Run 'Compute' on the payrun first.",
                )
            )
            return report

        seen_employees: set[str] = set()
        for slip in payrun.payslips:
            self._check_payslip(slip, report)
            key = str(slip.employee_id)
            if key in seen_employees:
                report.checks.append(
                    ValidationCheck(
                        code="DUPLICATE_EMPLOYEE_IN_PAYRUN",
                        severity=Severity.BLOCKER,
                        title="Duplicate payslip",
                        message=f"Employee appears more than once in this payrun.",
                        entity_type="Employee",
                        entity_id=key,
                        resolution_hint="Remove the duplicate payslip before validating.",
                    )
                )
            seen_employees.add(key)

        self._check_period_overlaps(payrun, report)
        return report

    # -- per-payslip checks --------------------------------------------------

    def _check_payslip(self, slip: Payslip, report: ValidationReport) -> None:
        employee = slip.employee
        label = employee.full_name if employee else str(slip.employee_id)

        if slip.status == PayslipStatus.CANCELLED:
            return

        if Decimal(slip.net_salary) < ZERO:
            report.checks.append(
                ValidationCheck(
                    code="NEGATIVE_NET_SALARY",
                    severity=Severity.BLOCKER,
                    title="Negative net salary",
                    message=f"{label}'s payslip has a negative net salary "
                    f"({slip.net_salary}).",
                    entity_type="Payslip",
                    entity_id=str(slip.id),
                    resolution_hint="Review deductions and salary rules for this employee.",
                )
            )

        if Decimal(slip.gross_salary) <= ZERO:
            report.checks.append(
                ValidationCheck(
                    code="ZERO_GROSS_SALARY",
                    severity=Severity.ERROR,
                    title="Zero gross salary",
                    message=f"{label}'s payslip has zero or negative gross salary.",
                    entity_type="Payslip",
                    entity_id=str(slip.id),
                    resolution_hint="Confirm the contract wage and salary structure are correct.",
                )
            )

        if employee is not None and not employee.has_bank_details:
            report.checks.append(
                ValidationCheck(
                    code="MISSING_BANK_DETAILS",
                    severity=Severity.BLOCKER,
                    title="Missing bank details",
                    message=f"{label} has no bank account on file; payment cannot be disbursed.",
                    entity_type="Employee",
                    entity_id=str(employee.id),
                    resolution_hint="Add bank account number and IFSC/routing code to the "
                    "employee record.",
                )
            )

        for warning in slip.warnings or []:
            code = warning.get("code", "PAYROLL_WARNING")
            if code in ("MISSING_BANK_DETAILS", "NEGATIVE_NET_SALARY", "ZERO_GROSS_SALARY"):
                continue  # already reported above with full severity
            report.checks.append(
                ValidationCheck(
                    code=code,
                    severity=Severity.WARNING,
                    title="Calculation warning",
                    message=f"{label}: {warning.get('message', code)}",
                    entity_type="Payslip",
                    entity_id=str(slip.id),
                )
            )

        if slip.contract_id:
            overlaps = self.resolver.detect_overlaps(slip.employee_id)
            if overlaps:
                report.checks.append(
                    ValidationCheck(
                        code="CONCURRENT_CONTRACTS",
                        severity=Severity.ERROR,
                        title="Overlapping contracts",
                        message=f"{label} has overlapping active contracts on file.",
                        entity_type="Employee",
                        entity_id=str(slip.employee_id),
                        resolution_hint="Resolve the contract overlap in the Contracts module.",
                    )
                )

    def _check_period_overlaps(self, payrun: Payrun, report: ValidationReport) -> None:
        """Warn when an employee already has a validated/paid payslip for an
        overlapping period from a different payrun (should be prevented by the
        unique constraint for exact periods, but partial overlaps are possible
        with irregular period boundaries)."""
        from sqlalchemy import select

        for slip in payrun.payslips:
            stmt = (
                select(Payslip)
                .where(Payslip.employee_id == slip.employee_id)
                .where(Payslip.id != slip.id)
                .where(Payslip.status.in_((PayslipStatus.VALIDATED, PayslipStatus.PAID)))
                .where(Payslip.period_start <= slip.period_end)
                .where(Payslip.period_end >= slip.period_start)
            )
            clash = self.db.execute(stmt).scalars().first()
            if clash is not None:
                label = slip.employee.full_name if slip.employee else str(slip.employee_id)
                report.checks.append(
                    ValidationCheck(
                        code="OVERLAPPING_FINALIZED_PAYSLIP",
                        severity=Severity.BLOCKER,
                        title="Overlapping finalized payslip",
                        message=(
                            f"{label} already has a finalized payslip "
                            f"({clash.reference}) covering an overlapping period."
                        ),
                        entity_type="Payslip",
                        entity_id=str(slip.id),
                        resolution_hint="Remove this payslip or adjust the payrun period.",
                    )
                )
