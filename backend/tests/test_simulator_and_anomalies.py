"""Simulator non-mutation and rule-based anomaly detection."""

from __future__ import annotations

from datetime import date, time
from decimal import Decimal

import pytest

from app.models.enums import AttendanceStatus, PayslipStatus
from app.models.hr import Attendance
from app.services.anomaly_service import PayrollAnomalyService
from app.services.payrun_service import PayrunService
from app.services.simulator_service import SimulatorService

PERIOD_START = date(2025, 4, 1)
PERIOD_END = date(2025, 4, 30)


# -- simulator -----------------------------------------------------


def test_simulate_wage_override_changes_result_without_persisting(
    db, employee, contract, structure
):
    baseline_wage = contract.wage
    result = SimulatorService(db, structure.organization_id).simulate(
        employee.id, PERIOD_START, PERIOD_END, override_wage=Decimal("100000")
    )

    assert Decimal(result["simulated"]["totals"]["basic"]) == Decimal("100000.00")
    assert Decimal(result["baseline"]["totals"]["basic"]) == Decimal("50000.00")
    assert Decimal(result["delta"]["basic"]) == Decimal("50000.00")

    # The real contract must be untouched.
    db.refresh(contract)
    assert contract.wage == baseline_wage


def test_simulate_does_not_create_a_payslip(db, employee, contract, structure):
    SimulatorService(db, structure.organization_id).simulate(
        employee.id, PERIOD_START, PERIOD_END, override_wage=Decimal("75000")
    )
    from sqlalchemy import select

    from app.models.payroll import Payslip

    count = db.execute(select(Payslip)).scalars().all()
    assert count == []


def test_simulate_rule_amount_override_is_isolated_to_simulation(
    db, employee, contract, structure
):
    original_transport = next(r for r in structure.rules if r.code == "TRANSPORT").amount

    result = SimulatorService(db, structure.organization_id).simulate(
        employee.id,
        PERIOD_START,
        PERIOD_END,
        override_rule_amounts={"TRANSPORT": Decimal("9999")},
    )

    sim_transport = next(
        line for line in result["simulated"]["lines"] if line["code"] == "TRANSPORT"
    )
    assert Decimal(sim_transport["amount"]) == Decimal("9999.00")

    db.refresh(structure)
    live_transport = next(r for r in structure.rules if r.code == "TRANSPORT")
    assert live_transport.amount == original_transport


def test_simulate_does_not_affect_a_real_payrun(db, employee, contract, structure):
    service = PayrunService(db, structure.organization_id)
    payrun = service.create(
        name="April Payroll",
        salary_structure_id=structure.id,
        period_start=PERIOD_START,
        period_end=PERIOD_END,
        created_by=None,
    )
    service.compute(payrun)
    db.commit()
    real_net_before = payrun.payslips[0].net_salary

    SimulatorService(db, structure.organization_id).simulate(
        employee.id, PERIOD_START, PERIOD_END, override_wage=Decimal("250000")
    )

    db.refresh(payrun)
    assert payrun.payslips[0].net_salary == real_net_before


# -- anomaly detection -----------------------------------------------------


def _compute_and_validate(db, structure, period_start=PERIOD_START, period_end=PERIOD_END):
    service = PayrunService(db, structure.organization_id)
    payrun = service.create(
        name="Payroll",
        salary_structure_id=structure.id,
        period_start=period_start,
        period_end=period_end,
        created_by=None,
    )
    service.compute(payrun)
    db.commit()
    payrun = service.finalize(payrun, validated_by=None)
    db.commit()
    return payrun


def test_excessive_overtime_is_flagged(db, employee, contract, structure):
    payrun = _compute_and_validate(db, structure)
    payrun.payslips[0].overtime_hours = Decimal("65")
    db.commit()

    anomalies = PayrollAnomalyService(db, structure.organization_id).scan_payrun(payrun.id)
    assert any(a.code == "EXCESSIVE_OVERTIME" for a in anomalies)


def test_normal_payslip_has_no_overtime_anomaly(db, employee, contract, structure):
    payrun = _compute_and_validate(db, structure)
    anomalies = PayrollAnomalyService(db, structure.organization_id).scan_payrun(payrun.id)
    assert not any(a.code == "EXCESSIVE_OVERTIME" for a in anomalies)


def test_unexplained_attendance_gap_is_flagged(db, employee, contract, structure):
    payrun = _compute_and_validate(db, structure)
    slip = payrun.payslips[0]
    slip.working_days = Decimal("22")
    slip.worked_days = Decimal("15")
    slip.leave_days = Decimal("0")
    db.commit()

    anomalies = PayrollAnomalyService(db, structure.organization_id).scan_payrun(payrun.id)
    assert any(a.code == "UNEXPLAINED_ATTENDANCE_GAP" for a in anomalies)


def test_zero_deductions_on_material_gross_is_flagged(db, employee, contract, structure):
    payrun = _compute_and_validate(db, structure)
    slip = payrun.payslips[0]
    slip.gross_salary = Decimal("73000")
    slip.total_deductions = Decimal("0")
    db.commit()

    anomalies = PayrollAnomalyService(db, structure.organization_id).scan_payrun(payrun.id)
    assert any(a.code == "ZERO_DEDUCTIONS" for a in anomalies)


def test_net_salary_swing_vs_trailing_average_is_flagged(db, employee, contract, structure):
    """A validated payslip much higher than the trailing average is flagged."""
    march_start, march_end = date(2025, 3, 1), date(2025, 3, 31)
    march_payrun = _compute_and_validate(db, structure, march_start, march_end)
    assert march_payrun.payslips[0].status == PayslipStatus.VALIDATED

    april_payrun = _compute_and_validate(db, structure)
    april_slip = april_payrun.payslips[0]
    april_slip.net_salary = march_payrun.payslips[0].net_salary * Decimal("2")
    db.commit()

    anomalies = PayrollAnomalyService(db, structure.organization_id).scan_payrun(april_payrun.id)
    assert any(a.code == "NET_SALARY_SWING" for a in anomalies)


def test_cancelled_payslip_is_never_flagged(db, employee, contract, structure):
    payrun = _compute_and_validate(db, structure)
    slip = payrun.payslips[0]
    slip.status = PayslipStatus.CANCELLED
    slip.overtime_hours = Decimal("100")
    db.commit()

    anomalies = PayrollAnomalyService(db, structure.organization_id).scan_payrun(payrun.id)
    assert anomalies == []
