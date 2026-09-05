"""Shared pytest fixtures: isolated in-memory database per test."""

from __future__ import annotations

from datetime import date, time
from decimal import Decimal

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
import app.models  # noqa: F401 - registers tables
from app.models.auth import Organization, User
from app.models.enums import (
    ComputationType,
    ContractStatus,
    EmployeeStatus,
    EmployeeType,
    RuleCategory,
    ScheduleType,
    TimeOffUnit,
    WageType,
)
from app.models.hr import (
    Contract,
    Employee,
    TimeOffType,
    WorkingSchedule,
    WorkingScheduleDay,
)
from app.models.payroll import SalaryRule, SalaryStructure


@pytest.fixture()
def db() -> Session:
    """Fresh in-memory SQLite database with foreign keys enforced."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)
    session = TestSession()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(engine)
        engine.dispose()


@pytest.fixture()
def org(db: Session) -> Organization:
    o = Organization(name="Test Co.", slug="test-co", is_active=True)
    db.add(o)
    db.commit()
    return o


@pytest.fixture()
def hr_user(db: Session, org: Organization) -> User:
    """A persisted user to act as the subject of audited/attributed writes
    (attendance corrections, allocation grants), where a bare random UUID
    would violate the foreign key to users."""
    u = User(
        organization_id=org.id,
        email="hr.manager@example.com",
        hashed_password="not-a-real-hash",
        full_name="HR Manager",
        is_active=True,
    )
    db.add(u)
    db.commit()
    return u


@pytest.fixture()
def schedule(db: Session, org: Organization) -> WorkingSchedule:
    """Mon-Fri, 09:30-18:30 with a 60 minute break = 8h/day, 40h/week."""
    ws = WorkingSchedule(
        organization_id=org.id,
        name="Standard", code="STD", schedule_type=str(ScheduleType.FIXED)
    )
    for weekday in range(7):
        working = weekday < 5
        ws.days.append(
            WorkingScheduleDay(
                weekday=weekday,
                is_working_day=working,
                start_time=time(9, 30) if working else None,
                end_time=time(18, 30) if working else None,
                break_minutes=60 if working else 0,
            )
        )
    ws.weekly_hours = Decimal("40")
    db.add(ws)
    db.commit()
    return ws


@pytest.fixture()
def structure(db: Session, org: Organization) -> SalaryStructure:
    """The canonical BASIC -> HRA -> GROSS -> PF -> NET structure."""
    s = SalaryStructure(
        organization_id=org.id, name="Regular", code="REGULAR", currency="INR", active=True
    )
    rules = [
        ("BASIC", "Basic", RuleCategory.BASIC, 10, ComputationType.FORMULA,
         None, None, None, "monthly_wage * (worked_days / working_days)"),
        ("HRA", "HRA", RuleCategory.ALLOWANCE, 20, ComputationType.PERCENTAGE,
         None, Decimal("40"), "basic", None),
        ("TRANSPORT", "Transport", RuleCategory.ALLOWANCE, 30, ComputationType.FIXED,
         Decimal("3000"), None, None, None),
        ("GROSS", "Gross", RuleCategory.GROSS, 40, ComputationType.FORMULA,
         None, None, None, "basic + hra + transport"),
        ("PF", "Provident Fund", RuleCategory.DEDUCTION, 50, ComputationType.FORMULA,
         None, None, None, "min(basic * 0.12, 1800)"),
        ("NET", "Net", RuleCategory.NET, 60, ComputationType.FORMULA,
         None, None, None, "gross - pf"),
    ]
    for code, name, cat, seq, ctype, amount, pct, base, formula in rules:
        s.rules.append(
            SalaryRule(
                code=code, name=name, category=str(cat), sequence=seq,
                computation_type=str(ctype), amount=amount, percentage=pct,
                percentage_base=base, formula=formula, active=True,
                contributes_to_gross=cat in (RuleCategory.BASIC, RuleCategory.ALLOWANCE),
            )
        )
    db.add(s)
    db.commit()
    return s


@pytest.fixture()
def employee(db: Session, org: Organization, schedule: WorkingSchedule) -> Employee:
    e = Employee(
        organization_id=org.id,
        employee_code="EMP-0001",
        first_name="Test",
        last_name="Employee",
        email="test.employee@example.com",
        hire_date=date(2024, 1, 1),
        department="Engineering",
        job_position="Engineer",
        employee_type=str(EmployeeType.FULL_TIME),
        status=str(EmployeeStatus.ACTIVE),
        bank_account_number="HDFC000123",
        bank_identifier="HDFC0001245",
        working_schedule_id=schedule.id,
    )
    db.add(e)
    db.commit()
    return e


@pytest.fixture()
def contract(
    db: Session,
    org: Organization,
    employee: Employee,
    structure: SalaryStructure,
    schedule: WorkingSchedule,
) -> Contract:
    c = Contract(
        organization_id=org.id,
        employee_id=employee.id,
        contract_number="CTR-0001",
        start_date=date(2024, 1, 1),
        end_date=None,
        wage=Decimal("50000"),
        wage_type=str(WageType.MONTHLY),
        employment_type=str(EmployeeType.FULL_TIME),
        salary_structure_id=structure.id,
        working_schedule_id=schedule.id,
        status=str(ContractStatus.ACTIVE),
    )
    db.add(c)
    db.commit()
    return c


@pytest.fixture()
def paid_leave_type(db: Session, org: Organization) -> TimeOffType:
    t = TimeOffType(
        organization_id=org.id,
        name="Paid Time Off", code="PTO", unit=str(TimeOffUnit.DAYS),
        requires_allocation=True, requires_approval=True,
        payroll_integration=True, is_paid=True, active=True,
    )
    db.add(t)
    db.commit()
    return t


@pytest.fixture()
def unpaid_leave_type(db: Session, org: Organization) -> TimeOffType:
    t = TimeOffType(
        organization_id=org.id,
        name="Unpaid Leave", code="UNPAID", unit=str(TimeOffUnit.DAYS),
        requires_allocation=False, requires_approval=True,
        payroll_integration=True, is_paid=False, active=True,
    )
    db.add(t)
    db.commit()
    return t
