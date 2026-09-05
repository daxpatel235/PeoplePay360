"""Payrun wizard service: eligibility, compute, validate, mark-paid."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from app.core.exceptions import (
    InvalidPayrunStateError,
    MissingBankDetailsError,
    PayrunAlreadyPaidError,
    PayrunAlreadyValidatedError,
    PayrunHasBlockingErrorsError,
)
from app.engines.validation import PayrollValidationEngine
from app.models.enums import PaymentMethod, PayrunStatus, PayslipStatus
from app.services.eligibility_service import PayrollEligibilityService
from app.services.payrun_service import PayrunService

PERIOD_START = date(2025, 4, 1)
PERIOD_END = date(2025, 4, 30)


def _make_payrun(db, structure):
    service = PayrunService(db, structure.organization_id)
    payrun = service.create(
        name="April 2025 Payroll",
        salary_structure_id=structure.id,
        period_start=PERIOD_START,
        period_end=PERIOD_END,
        created_by=None,
    )
    db.commit()
    return service, payrun


# -- eligibility -------------------------------------------------------------


def test_eligible_employee_with_contract_and_bank_details_passes(db, employee, contract):
    report = PayrollEligibilityService(db, employee.organization_id).evaluate(PERIOD_START, PERIOD_END)
    assert len(report.eligible) == 1
    assert report.eligible[0].employee.id == employee.id
    assert report.ineligible == []


def test_missing_bank_details_makes_employee_ineligible(db, employee, contract):
    employee.bank_account_number = None
    employee.bank_identifier = None
    db.commit()

    report = PayrollEligibilityService(db, employee.organization_id).evaluate(PERIOD_START, PERIOD_END)
    assert report.eligible == []
    assert len(report.ineligible) == 1
    codes = {r.code for r in report.ineligible[0].reasons}
    assert "MISSING_BANK_DETAILS" in codes


def test_no_contract_makes_employee_ineligible(db, employee):
    report = PayrollEligibilityService(db, employee.organization_id).evaluate(PERIOD_START, PERIOD_END)
    assert report.eligible == []
    assert report.ineligible[0].reasons[0].code == "NO_APPLICABLE_CONTRACT"


def test_missing_salary_structure_on_contract_is_reported(db, employee, contract):
    contract.salary_structure_id = None
    db.commit()

    report = PayrollEligibilityService(db, employee.organization_id).evaluate(PERIOD_START, PERIOD_END)
    assert report.eligible == []
    codes = {r.code for r in report.ineligible[0].reasons}
    assert "MISSING_SALARY_STRUCTURE" in codes


# -- compute -------------------------------------------------------------


def test_compute_generates_payslips_for_eligible_employees(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)

    payrun, generated, skipped = service.compute(payrun)
    db.commit()

    assert generated == 1
    assert skipped == []
    assert payrun.status == PayrunStatus.COMPUTED
    assert payrun.employee_count == 1
    assert payrun.total_net > Decimal("0")
    assert len(payrun.payslips) == 1
    assert payrun.payslips[0].status == PayslipStatus.COMPUTED


def test_compute_skips_ineligible_employees_with_reasons(db, employee, contract, structure):
    employee.bank_account_number = None
    employee.bank_identifier = None
    db.commit()

    service, payrun = _make_payrun(db, structure)
    payrun, generated, skipped = service.compute(payrun)

    assert generated == 0
    assert len(skipped) == 1
    assert skipped[0].reasons[0].code == "MISSING_BANK_DETAILS"
    assert payrun.warnings[0]["code"] == "MISSING_BANK_DETAILS"


def test_recomputing_a_draft_payslip_does_not_duplicate_lines(
    db, employee, contract, structure
):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    db.commit()
    first_line_count = len(payrun.payslips[0].lines)

    service.compute(payrun)
    db.commit()

    assert len(payrun.payslips) == 1
    assert len(payrun.payslips[0].lines) == first_line_count


def test_compute_on_validated_payrun_is_rejected(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    service.finalize(payrun, validated_by=None)
    db.commit()

    with pytest.raises(InvalidPayrunStateError):
        service.compute(payrun)


# -- validation engine -----------------------------------------------------


def test_validation_engine_blocks_on_no_payslips(db, structure):
    service, payrun = _make_payrun(db, structure)
    report = PayrollValidationEngine(db).validate(payrun)
    assert not report.can_validate
    assert report.error_count >= 1
    assert report.checks[0].code == "NO_PAYSLIPS"


def test_validation_engine_blocks_on_negative_net_salary(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    db.commit()

    payrun.payslips[0].net_salary = Decimal("-500.00")
    db.commit()

    report = PayrollValidationEngine(db).validate(payrun)
    assert not report.can_validate
    assert any(c.code == "NEGATIVE_NET_SALARY" for c in report.checks)


def test_validation_engine_blocks_on_missing_bank_details(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    db.commit()

    employee.bank_account_number = None
    employee.bank_identifier = None
    db.commit()

    report = PayrollValidationEngine(db).validate(payrun)
    assert not report.can_validate
    assert any(c.code == "MISSING_BANK_DETAILS" for c in report.checks)


def test_validation_engine_passes_clean_payrun(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    db.commit()

    report = PayrollValidationEngine(db).validate(payrun)
    assert report.can_validate
    assert report.error_count == 0


# -- finalize / validate -----------------------------------------------------


def test_finalize_transitions_payrun_and_payslips_to_validated(
    db, employee, contract, structure
):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    db.commit()

    payrun = service.finalize(payrun, validated_by=None)
    db.commit()

    assert payrun.status == PayrunStatus.VALIDATED
    assert payrun.validated_at is not None
    assert all(s.status == PayslipStatus.VALIDATED for s in payrun.payslips)


def test_finalize_raises_when_blocking_errors_exist(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    db.commit()

    payrun.payslips[0].net_salary = Decimal("-1")
    db.commit()

    with pytest.raises(PayrunHasBlockingErrorsError):
        service.finalize(payrun, validated_by=None)


def test_finalize_twice_raises_already_validated(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    service.finalize(payrun, validated_by=None)
    db.commit()

    with pytest.raises(PayrunAlreadyValidatedError):
        service.finalize(payrun, validated_by=None)


def test_finalize_before_compute_is_rejected(db, structure):
    service, payrun = _make_payrun(db, structure)
    with pytest.raises(InvalidPayrunStateError):
        service.finalize(payrun, validated_by=None)


# -- mark paid -----------------------------------------------------


def test_mark_paid_creates_payment_records_and_updates_status(
    db, employee, contract, structure
):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    service.finalize(payrun, validated_by=None)
    db.commit()

    payrun, payments = service.mark_paid(
        payrun,
        paid_by=None,
        payment_date=None,
        payment_method=PaymentMethod.BANK_TRANSFER,
        transaction_reference=None,
    )
    db.commit()

    assert payrun.status == PayrunStatus.PAID
    assert len(payments) == 1
    assert payments[0].amount == payrun.payslips[0].net_salary
    assert payrun.payslips[0].status == PayslipStatus.PAID


def test_mark_paid_before_validated_is_rejected(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    db.commit()

    with pytest.raises(InvalidPayrunStateError):
        service.mark_paid(
            payrun,
            paid_by=None,
            payment_date=None,
            payment_method=PaymentMethod.BANK_TRANSFER,
            transaction_reference=None,
        )


def test_mark_paid_twice_raises_already_paid(db, employee, contract, structure):
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    service.finalize(payrun, validated_by=None)
    service.mark_paid(
        payrun,
        paid_by=None,
        payment_date=None,
        payment_method=PaymentMethod.BANK_TRANSFER,
        transaction_reference=None,
    )
    db.commit()

    with pytest.raises(PayrunAlreadyPaidError):
        service.mark_paid(
            payrun,
            paid_by=None,
            payment_date=None,
            payment_method=PaymentMethod.BANK_TRANSFER,
            transaction_reference=None,
        )


def test_mark_paid_refuses_employee_with_no_bank_details(db, employee, contract, structure):
    """Bank details could be removed between validate and mark-paid; must not pay blind."""
    service, payrun = _make_payrun(db, structure)
    service.compute(payrun)
    service.finalize(payrun, validated_by=None)
    db.commit()

    employee.bank_account_number = None
    employee.bank_identifier = None
    db.commit()

    with pytest.raises(MissingBankDetailsError):
        service.mark_paid(
            payrun,
            paid_by=None,
            payment_date=None,
            payment_method=PaymentMethod.BANK_TRANSFER,
            transaction_reference=None,
        )
