"""Payrun orchestration: create, compute, validate, mark paid.

This is the service layer behind the payrun wizard. It never computes
payroll numbers itself - that stays in PayrollEngine / PayslipService -
it only sequences eligibility screening, payslip generation, validation
and payment creation, and keeps the Payrun's aggregate totals in sync.
"""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.core.exceptions import (
    InvalidPayrollPeriodError,
    InvalidPayrunStateError,
    MissingBankDetailsError,
    NotFoundError,
    PayrunAlreadyPaidError,
    PayrunAlreadyValidatedError,
    PayrunHasBlockingErrorsError,
)
from app.core.tenancy import scoped
from app.engines.validation import PayrollValidationEngine, ValidationReport
from app.models.enums import PaymentMethod, PaymentStatus, PayrunStatus, PayslipStatus
from app.models.payroll import Payment, Payrun, SalaryStructure
from app.services.eligibility_service import EligibilityReport, PayrollEligibilityService
from app.services.payslip_service import PayslipService

ZERO = Decimal("0")


class PayrunService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id
        self.eligibility = PayrollEligibilityService(db, organization_id)
        self.payslips = PayslipService(db, organization_id)
        self.validation_engine = PayrollValidationEngine(db)

    # -- lookups -------------------------------------------------------------

    def get(self, payrun_id: uuid.UUID) -> Payrun:
        payrun = self.db.get(Payrun, payrun_id)
        if payrun is None or payrun.organization_id != self.organization_id:
            raise NotFoundError("Payrun not found.")
        return payrun

    def list(
        self, *, page: int = 1, page_size: int = 25, status: str | None = None
    ) -> tuple[list[Payrun], int]:
        from sqlalchemy import func

        stmt = scoped(select(Payrun), Payrun, self.organization_id)
        if status:
            stmt = stmt.where(Payrun.status == status)
        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()
        stmt = (
            stmt.order_by(Payrun.period_start.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self.db.execute(stmt).scalars().all()), total

    # -- step 1: eligibility (wizard preview, no writes) ---------------------

    def check_eligibility(
        self,
        period_start: date,
        period_end: date,
        *,
        employee_ids: list[uuid.UUID] | None = None,
        salary_structure_id: uuid.UUID | None = None,
    ) -> EligibilityReport:
        if period_end < period_start:
            raise InvalidPayrollPeriodError("period_end must not be before period_start.")
        return self.eligibility.evaluate(
            period_start,
            period_end,
            employee_ids=employee_ids,
            required_structure_id=salary_structure_id,
        )

    # -- step 2: create the draft payrun --------------------------------------

    def create(
        self,
        *,
        name: str,
        salary_structure_id: uuid.UUID,
        period_start: date,
        period_end: date,
        created_by: uuid.UUID | None,
    ) -> Payrun:
        if period_end < period_start:
            raise InvalidPayrollPeriodError("period_end must not be before period_start.")

        structure = self.db.get(SalaryStructure, salary_structure_id)
        if structure is None or structure.organization_id != self.organization_id:
            raise NotFoundError("Salary structure not found.")

        reference = self._next_reference(period_end)
        payrun = Payrun(
            organization_id=self.organization_id,
            name=name,
            reference=reference,
            salary_structure_id=salary_structure_id,
            period_start=period_start,
            period_end=period_end,
            status=PayrunStatus.DRAFT,
            created_by=created_by,
        )
        self.db.add(payrun)
        self.db.flush()
        return payrun

    # -- step 3: compute ------------------------------------------------------

    def compute(
        self, payrun: Payrun, *, employee_ids: list[uuid.UUID] | None = None
    ) -> tuple[Payrun, int, list]:
        """Generates/refreshes draft payslips for every eligible employee.

        Returns (payrun, generated_count, skipped_employees).
        """
        if payrun.status in (PayrunStatus.VALIDATED, PayrunStatus.PAID):
            raise InvalidPayrunStateError(
                f"Payrun is already {payrun.status.lower()} and cannot be recomputed.",
            )

        report = self.eligibility.evaluate(
            payrun.period_start,
            payrun.period_end,
            employee_ids=employee_ids,
            required_structure_id=payrun.salary_structure_id,
        )

        generated = 0
        for candidate in report.eligible:
            self.payslips.generate(
                candidate.employee,
                payrun.period_start,
                payrun.period_end,
                payrun=payrun,
                structure=payrun.salary_structure,
                replace_draft=True,
            )
            generated += 1

        payrun.status = PayrunStatus.COMPUTED
        payrun.computed_at = utcnow()
        payrun.warnings = [
            {
                "code": reason.code,
                "message": reason.message,
                "employee_id": str(ineligible.employee.id),
                "employee_code": ineligible.employee.employee_code,
            }
            for ineligible in report.ineligible
            for reason in ineligible.reasons
        ]
        self._recompute_totals(payrun)
        self.db.flush()
        return payrun, generated, report.ineligible

    # -- step 4: validate -----------------------------------------------------

    def validate(self, payrun: Payrun) -> ValidationReport:
        """Runs the validation engine without changing state (dry-run)."""
        return self.validation_engine.validate(payrun)

    def finalize(self, payrun: Payrun, *, validated_by: uuid.UUID | None) -> Payrun:
        """Validates and, if clean, transitions the payrun (and its payslips)
        to VALIDATED. Payslip snapshots are already immutable; this only flips
        status so later rule edits can never rewrite this payrun's history.
        """
        if payrun.status == PayrunStatus.VALIDATED:
            raise PayrunAlreadyValidatedError()
        if payrun.status == PayrunStatus.PAID:
            raise PayrunAlreadyPaidError()
        if payrun.status != PayrunStatus.COMPUTED:
            raise InvalidPayrunStateError(
                "Payrun must be computed before it can be validated."
            )

        report = self.validation_engine.validate(payrun)
        if not report.can_validate:
            raise PayrunHasBlockingErrorsError(
                details={
                    "errors": [
                        {
                            "code": c.code,
                            "severity": c.severity,
                            "title": c.title,
                            "message": c.message,
                        }
                        for c in report.checks
                        if c.severity in ("ERROR", "BLOCKER")
                    ]
                }
            )

        now = utcnow()
        for slip in payrun.payslips:
            if slip.status == PayslipStatus.CANCELLED:
                continue
            slip.status = PayslipStatus.VALIDATED
            slip.validated_at = now

        payrun.status = PayrunStatus.VALIDATED
        payrun.validated_at = now
        payrun.validated_by = validated_by
        self._recompute_totals(payrun)
        self.db.flush()
        return payrun

    # -- step 5: mark paid + payment records -----------------------------------

    def mark_paid(
        self,
        payrun: Payrun,
        *,
        paid_by: uuid.UUID | None,
        payment_date: date | None,
        payment_method: PaymentMethod,
        transaction_reference: str | None,
    ) -> tuple[Payrun, list[Payment]]:
        if payrun.status == PayrunStatus.PAID:
            raise PayrunAlreadyPaidError()
        if payrun.status != PayrunStatus.VALIDATED:
            raise InvalidPayrunStateError("Payrun must be validated before it can be paid.")

        payable = [s for s in payrun.payslips if s.status != PayslipStatus.CANCELLED]

        # Pre-flight: report *every* employee missing bank details in one go,
        # before writing anything. Checking inside the payment loop instead
        # would surface only the first offender, forcing the payroll officer
        # to re-run and re-fix one employee at a time.
        missing = [
            s for s in payable if s.employee is None or not s.employee.has_bank_details
        ]
        if missing:
            raise MissingBankDetailsError(
                f"{len(missing)} employee(s) are missing bank details and cannot be paid.",
                details={
                    "employees": [
                        {
                            "employee_id": str(s.employee_id),
                            "employee_code": s.employee.employee_code if s.employee else None,
                            "employee_name": s.employee.full_name if s.employee else None,
                            "payslip_reference": s.reference,
                        }
                        for s in missing
                    ]
                },
            )

        pay_date = payment_date or date.today()
        payments: list[Payment] = []
        for slip in payable:
            payment = Payment(
                payslip_id=slip.id,
                employee_id=slip.employee_id,
                amount=slip.net_salary,
                payment_date=pay_date,
                payment_method=payment_method,
                transaction_reference=transaction_reference,
                # No real bank rail is integrated: recorded as PROCESSING, never
                # claimed as an actual completed transfer.
                status=PaymentStatus.PROCESSING,
                notes="Recorded via payrun mark-paid. No live bank transfer was executed; "
                "this reflects the payroll system's record of intended disbursement.",
            )
            self.db.add(payment)
            payments.append(payment)
            slip.status = PayslipStatus.PAID

        payrun.status = PayrunStatus.PAID
        payrun.paid_at = utcnow()
        payrun.paid_by = paid_by
        self.db.flush()
        return payrun, payments

    # -- internals -------------------------------------------------------------

    def _recompute_totals(self, payrun: Payrun) -> None:
        active_slips = [s for s in payrun.payslips if s.status != PayslipStatus.CANCELLED]
        payrun.employee_count = len(active_slips)
        payrun.total_gross = sum((Decimal(s.gross_salary) for s in active_slips), ZERO)
        payrun.total_deductions = sum(
            (Decimal(s.total_deductions) for s in active_slips), ZERO
        )
        payrun.total_net = sum((Decimal(s.net_salary) for s in active_slips), ZERO)

    def _next_reference(self, period_end: date) -> str:
        from sqlalchemy import func

        stamp = period_end.strftime("%Y%m")
        stmt = scoped(
            select(func.count()).select_from(Payrun), Payrun, self.organization_id
        ).where(Payrun.reference.like(f"PR-{stamp}-%"))
        count = self.db.execute(stmt).scalar_one()
        return f"PR-{stamp}-{count + 1:03d}"
