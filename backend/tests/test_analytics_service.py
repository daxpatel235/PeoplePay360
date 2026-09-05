"""Dashboard and report aggregates."""

from __future__ import annotations

from datetime import date, time
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.models.auth import Organization
from app.models.enums import (
    AttendanceStatus,
    EmployeeStatus,
    EmployeeType,
    PayslipStatus,
    TimeOffStatus,
)
from app.models.hr import Attendance, Employee, TimeOffRequest
from app.models.payroll import Payslip
from app.services.analytics_service import AnalyticsService

TODAY = date(2025, 6, 16)  # a Monday


def _payslip(org, employee, *, period: tuple[date, date], gross, net, deductions, status):
    start, end = period
    return Payslip(
        organization_id=org.id,
        employee_id=employee.id,
        reference=f"PS-{start:%Y%m}-{employee.employee_code}-{status[:3]}",
        period_start=start,
        period_end=end,
        working_days=Decimal("22"),
        worked_days=Decimal("22"),
        basic_salary=Decimal(gross),
        gross_salary=Decimal(gross),
        total_deductions=Decimal(deductions),
        net_salary=Decimal(net),
        status=status,
    )


def _employee(db: Session, org: Organization, code: str, department: str) -> Employee:
    e = Employee(
        organization_id=org.id,
        employee_code=code,
        first_name=code,
        last_name="Person",
        email=f"{code.lower()}@example.com",
        hire_date=date(2024, 1, 1),
        department=department,
        job_position="Account Executive",
        employee_type=str(EmployeeType.FULL_TIME),
        status=str(EmployeeStatus.ACTIVE),
    )
    db.add(e)
    db.commit()
    return e


@pytest.fixture()
def sales_employee(db: Session, org: Organization) -> Employee:
    return _employee(db, org, "EMP-0002", "Sales")


@pytest.fixture()
def draft_employee(db: Session, org: Organization) -> Employee:
    return _employee(db, org, "EMP-0003", "Sales")


def test_dashboard_counts_presence_leave_and_pending(
    db: Session, org: Organization, employee: Employee, sales_employee: Employee,
    paid_leave_type,
):
    db.add(
        Attendance(
            organization_id=org.id,
            employee_id=employee.id,
            date=TODAY,
            check_in=time(9, 30),
            check_out=time(18, 30),
            worked_hours=Decimal("8"),
            expected_hours=Decimal("8"),
            status=str(AttendanceStatus.PRESENT),
        )
    )
    # Absent today: must not count as present.
    db.add(
        Attendance(
            organization_id=org.id,
            employee_id=sales_employee.id,
            date=TODAY,
            worked_hours=Decimal("0"),
            expected_hours=Decimal("8"),
            status=str(AttendanceStatus.ABSENT),
        )
    )
    # An approved leave spanning today, and a submitted one awaiting a decision.
    db.add(
        TimeOffRequest(
            employee_id=sales_employee.id,
            time_off_type_id=paid_leave_type.id,
            start_date=date(2025, 6, 15),
            end_date=date(2025, 6, 18),
            duration=Decimal("3"),
            status=str(TimeOffStatus.APPROVED),
        )
    )
    db.add(
        TimeOffRequest(
            employee_id=employee.id,
            time_off_type_id=paid_leave_type.id,
            start_date=date(2025, 7, 1),
            end_date=date(2025, 7, 2),
            duration=Decimal("2"),
            status=str(TimeOffStatus.SUBMITTED),
        )
    )
    db.commit()

    summary = AnalyticsService(db, org.id).dashboard(today=TODAY)

    assert summary.total_employees == 2
    assert summary.active_employees == 2
    assert summary.present_today == 1
    assert summary.on_leave_today == 1
    assert summary.pending_time_off == 1


def test_trend_counts_only_validated_and_paid_payslips(
    db: Session, org: Organization, employee: Employee, sales_employee: Employee,
    draft_employee: Employee,
):
    may = (date(2025, 5, 1), date(2025, 5, 31))
    june = (date(2025, 6, 1), date(2025, 6, 30))
    # A payslip is unique per employee and period, so the excluded-status rows
    # belong to their own employees rather than duplicating June for one.
    db.add_all(
        [
            _payslip(org, employee, period=may, gross=50000, net=44000,
                     deductions=6000, status=str(PayslipStatus.PAID)),
            _payslip(org, employee, period=june, gross=60000, net=52000,
                     deductions=8000, status=str(PayslipStatus.VALIDATED)),
            # Neither of these is a real cost yet.
            _payslip(org, sales_employee, period=june, gross=99999, net=99999,
                     deductions=0, status=str(PayslipStatus.DRAFT)),
            _payslip(org, draft_employee, period=june, gross=77777, net=77777,
                     deductions=0, status=str(PayslipStatus.CANCELLED)),
        ]
    )
    db.commit()

    trend = AnalyticsService(db, org.id).payroll_trend(months=6, until=date(2025, 6, 30))

    assert [t.period for t in trend] == ["2025-05", "2025-06"]  # oldest first
    assert trend[0].gross == Decimal("50000")
    assert trend[1].gross == Decimal("60000")
    assert trend[1].deductions == Decimal("8000")


def test_report_breaks_down_by_department(
    db: Session, org: Organization, employee: Employee, sales_employee: Employee
):
    june = (date(2025, 6, 1), date(2025, 6, 30))
    db.add(
        _payslip(org, employee, period=june, gross=60000, net=52000,
                 deductions=8000, status=str(PayslipStatus.PAID))
    )
    db.commit()

    report = AnalyticsService(db, org.id).report(
        period_start=date(2025, 6, 1), period_end=date(2025, 6, 30)
    )

    assert report.total_gross == Decimal("60000")
    assert report.total_net == Decimal("52000")
    assert report.payslip_count == 1

    by_dept = {d.department: d for d in report.by_department}
    assert by_dept["Engineering"].gross == Decimal("60000")
    # Sales has people but no payroll this period: present with zero cost,
    # rather than dropped from the report.
    assert by_dept["Sales"].headcount == 1
    assert by_dept["Sales"].gross == Decimal("0")


def test_aggregates_are_scoped_to_the_organization(
    db: Session, org: Organization, employee: Employee
):
    other = Organization(name="Other Co.", slug="other-co", is_active=True)
    db.add(other)
    db.commit()
    other_employee = Employee(
        organization_id=other.id,
        employee_code="OTHER-1",
        first_name="Other",
        last_name="Person",
        email="other.person@example.com",
        hire_date=date(2024, 1, 1),
        department="Engineering",
        job_position="Engineer",
        employee_type=str(EmployeeType.FULL_TIME),
        status=str(EmployeeStatus.ACTIVE),
    )
    db.add(other_employee)
    db.commit()
    june = (date(2025, 6, 1), date(2025, 6, 30))
    db.add(
        _payslip(other, other_employee, period=june, gross=1_000_000, net=900_000,
                 deductions=100_000, status=str(PayslipStatus.PAID))
    )
    db.commit()

    report = AnalyticsService(db, org.id).report(
        period_start=date(2025, 6, 1), period_end=date(2025, 6, 30)
    )

    assert report.total_gross == Decimal("0")
    assert report.headcount == 1
    assert [d.department for d in report.by_department] == ["Engineering"]
    assert report.by_department[0].headcount == 1
