"""Payroll engine: rule sequencing, configuration-driven behaviour, pro-rating."""

from __future__ import annotations

from datetime import date, time
from decimal import Decimal

import pytest

from app.core.exceptions import InvalidSalaryRuleError
from app.engines.context import ContextBuilder
from app.engines.payroll import PayrollEngine
from app.models.enums import (
    AttendanceStatus,
    ComputationType,
    RuleCategory,
    TimeOffStatus,
)
from app.models.hr import Attendance, TimeOffRequest
from app.models.payroll import SalaryRule

PERIOD_START = date(2025, 4, 1)   # April 2025: 22 working days (Mon-Fri)
PERIOD_END = date(2025, 4, 30)


def calculate(db, employee, contract, structure):
    context = ContextBuilder(db).build(employee, contract, PERIOD_START, PERIOD_END)
    return PayrollEngine().calculate(context, structure), context


def test_full_attendance_pays_full_wage(db, employee, contract, structure):
    """No attendance recorded -> assume full month, pay the contract wage."""
    result, _ = calculate(db, employee, contract, structure)

    assert result.basic == Decimal("50000.00")
    assert result.gross == Decimal("50000.00") + Decimal("20000.00") + Decimal("3000.00")
    assert result.net == result.gross - Decimal("1800.00")


def test_rules_execute_in_sequence_order(db, employee, contract, structure):
    result, _ = calculate(db, employee, contract, structure)
    sequences = [line.sequence for line in result.lines]
    assert sequences == sorted(sequences)
    assert [line.code for line in result.lines] == [
        "BASIC", "HRA", "TRANSPORT", "GROSS", "PF", "NET",
    ]


def test_hra_derives_from_basic(db, employee, contract, structure):
    """A percentage rule must use the value the earlier rule produced."""
    result, _ = calculate(db, employee, contract, structure)
    basic = next(l for l in result.lines if l.code == "BASIC")
    hra = next(l for l in result.lines if l.code == "HRA")

    assert hra.base_amount == basic.amount
    assert hra.percentage == Decimal("40.000")
    assert hra.amount == basic.amount * Decimal("40") / Decimal(100)


def test_changing_a_rule_changes_payroll(db, employee, contract, structure):
    """Configuration-driven: editing the HRA rate must move the result."""
    before, _ = calculate(db, employee, contract, structure)

    hra_rule = next(r for r in structure.rules if r.code == "HRA")
    hra_rule.percentage = Decimal("50")
    db.commit()
    db.refresh(structure)

    after, _ = calculate(db, employee, contract, structure)
    assert after.gross > before.gross
    hra_line = next(l for l in after.lines if l.code == "HRA")
    assert hra_line.amount == Decimal("25000.00")


def test_deactivating_a_rule_removes_it(db, employee, contract, structure):
    transport = next(r for r in structure.rules if r.code == "TRANSPORT")
    transport.active = False
    db.commit()
    db.refresh(structure)

    result, _ = calculate(db, employee, contract, structure)
    assert all(line.code != "TRANSPORT" for line in result.lines)


def test_unpaid_leave_reduces_pay(db, employee, contract, structure, unpaid_leave_type):
    """Unpaid leave must pro-rate the salary down."""
    baseline, _ = calculate(db, employee, contract, structure)

    db.add(
        TimeOffRequest(
            employee_id=employee.id,
            time_off_type_id=unpaid_leave_type.id,
            start_date=date(2025, 4, 7),
            end_date=date(2025, 4, 11),
            duration=Decimal("5"),
            status=str(TimeOffStatus.APPROVED),
        )
    )
    db.commit()

    reduced, context = calculate(db, employee, contract, structure)
    assert context.leave.unpaid_leave_days == Decimal("5")
    assert reduced.basic < baseline.basic
    assert reduced.net < baseline.net


def test_paid_leave_does_not_reduce_pay(db, employee, contract, structure, paid_leave_type):
    baseline, _ = calculate(db, employee, contract, structure)

    db.add(
        TimeOffRequest(
            employee_id=employee.id,
            time_off_type_id=paid_leave_type.id,
            start_date=date(2025, 4, 7),
            end_date=date(2025, 4, 9),
            duration=Decimal("3"),
            status=str(TimeOffStatus.APPROVED),
        )
    )
    db.commit()

    result, context = calculate(db, employee, contract, structure)
    assert context.leave.paid_leave_days == Decimal("3")
    assert context.leave.unpaid_leave_days == Decimal("0")
    assert result.basic == baseline.basic


def test_pending_leave_is_ignored(db, employee, contract, structure, unpaid_leave_type):
    """Only APPROVED leave may affect payroll."""
    baseline, _ = calculate(db, employee, contract, structure)

    db.add(
        TimeOffRequest(
            employee_id=employee.id,
            time_off_type_id=unpaid_leave_type.id,
            start_date=date(2025, 4, 7),
            end_date=date(2025, 4, 11),
            duration=Decimal("5"),
            status=str(TimeOffStatus.SUBMITTED),
        )
    )
    db.commit()

    result, _ = calculate(db, employee, contract, structure)
    assert result.basic == baseline.basic


def test_pf_cap_is_enforced_by_formula(db, employee, contract, structure):
    """min(basic * 0.12, 1800) - the cap must bind at this wage."""
    result, _ = calculate(db, employee, contract, structure)
    pf = next(l for l in result.lines if l.code == "PF")
    assert pf.amount == Decimal("1800.00")


def test_every_line_is_explainable(db, employee, contract, structure):
    result, _ = calculate(db, employee, contract, structure)
    for line in result.lines:
        assert line.explanation
        assert line.category
        assert line.computation_type


def test_snapshot_contains_rules_and_context(db, employee, contract, structure):
    result, _ = calculate(db, employee, contract, structure)
    snapshot = result.snapshot()

    assert len(snapshot["lines"]) == len(result.lines)
    assert snapshot["totals"]["net"] == str(result.net)
    assert snapshot["context"]["contract"]["number"] == contract.contract_number
    # Formulas are captured so later rule edits cannot rewrite history.
    assert any(line["formula"] for line in snapshot["lines"])


def test_structure_with_no_active_rules_is_rejected(db, employee, contract, structure):
    for rule in structure.rules:
        rule.active = False
    db.commit()
    db.refresh(structure)

    with pytest.raises(InvalidSalaryRuleError):
        calculate(db, employee, contract, structure)


def test_fixed_rule_without_amount_is_rejected(db, employee, contract, structure):
    structure.rules.append(
        SalaryRule(
            code="BROKEN", name="Broken", category=str(RuleCategory.ALLOWANCE),
            sequence=35, computation_type=str(ComputationType.FIXED),
            amount=None, active=True,
        )
    )
    db.commit()
    db.refresh(structure)

    with pytest.raises(InvalidSalaryRuleError):
        calculate(db, employee, contract, structure)


def test_percentage_rule_with_unknown_base_is_rejected(db, employee, contract, structure):
    structure.rules.append(
        SalaryRule(
            code="BADBASE", name="Bad base", category=str(RuleCategory.ALLOWANCE),
            sequence=36, computation_type=str(ComputationType.PERCENTAGE),
            percentage=Decimal("10"), percentage_base="does_not_exist", active=True,
        )
    )
    db.commit()
    db.refresh(structure)

    with pytest.raises(InvalidSalaryRuleError):
        calculate(db, employee, contract, structure)


def test_attendance_absence_reduces_worked_days(db, employee, contract, structure):
    """Recorded attendance replaces the assume-full-month default."""
    for day in range(1, 11):
        d = date(2025, 4, day)
        if d.weekday() >= 5:
            continue
        db.add(
            Attendance(
                organization_id=employee.organization_id,
                employee_id=employee.id,
                date=d,
                check_in=time(9, 30),
                check_out=time(18, 30),
                worked_hours=Decimal("8"),
                expected_hours=Decimal("8"),
                status=str(AttendanceStatus.PRESENT),
            )
        )
    db.commit()

    result, context = calculate(db, employee, contract, structure)
    assert context.attendance.records > 0
    # Only ~8 days recorded out of 22 -> pay is pro-rated down.
    assert context.worked_days < context.working_days
    assert result.basic < Decimal("50000.00")


def test_missing_bank_details_raises_warning(db, employee, contract, structure):
    employee.bank_account_number = None
    employee.bank_identifier = None
    db.commit()

    result, _ = calculate(db, employee, contract, structure)
    assert any(w["code"] == "MISSING_BANK_DETAILS" for w in result.warnings)


def test_annual_wage_is_normalised_to_monthly(db, employee, contract, structure):
    contract.wage = Decimal("600000")
    contract.wage_type = "ANNUAL"
    db.commit()

    result, context = calculate(db, employee, contract, structure)
    assert context.monthly_wage == Decimal("50000.00")
    assert result.basic == Decimal("50000.00")
