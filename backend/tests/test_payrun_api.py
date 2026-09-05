"""API integration tests for the payrun wizard and payroll explainability/
simulation/anomaly endpoints, including RBAC enforcement."""

from __future__ import annotations

from datetime import date, time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.permissions import ALL_PERMISSIONS, PERMISSION_DESCRIPTIONS, ROLE_PERMISSIONS
from app.core.security import hash_password
import app.models  # noqa: F401  - must precede create_all
from app.main import app as fastapi_app
from app.models.auth import Organization, Permission, Role, User
from app.models.enums import (
    ComputationType,
    ContractStatus,
    EmployeeStatus,
    EmployeeType,
    RuleCategory,
    RoleName,
    ScheduleType,
    WageType,
)
from app.models.hr import Contract, Employee, WorkingSchedule, WorkingScheduleDay
from app.models.payroll import SalaryRule, SalaryStructure

PASSWORD = "Password123!"


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )

    @event.listens_for(engine, "connect")
    def _fk(dbapi_connection, _record):
        cur = dbapi_connection.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)

    def _override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    fastapi_app.dependency_overrides[get_db] = _override_get_db

    db = TestSession()
    org = Organization(name="Test Co.", slug="test-co", is_active=True)
    db.add(org)
    db.flush()
    perms = {}
    for code in sorted(ALL_PERMISSIONS):
        p = Permission(code=code, description=PERMISSION_DESCRIPTIONS.get(code, code))
        db.add(p)
        perms[code] = p
    db.flush()

    for role_name, codes in ROLE_PERMISSIONS.items():
        role = Role(name=str(role_name), description=f"{role_name}")
        role.permissions = [perms[c] for c in sorted(codes)]
        db.add(role)
        db.flush()
        user = User(
            organization_id=org.id,
            email=f"{str(role_name).lower()}@test.com",
            full_name=f"{role_name} User",
            hashed_password=hash_password(PASSWORD),
            is_active=True,
        )
        user.roles = [role]
        db.add(user)

    # A user with no assignable role at all - just the self-service baseline
    # every authenticated user gets (there is no EMPLOYEE role).
    db.add(
        User(
            organization_id=org.id,
            email="employee@test.com",
            full_name="Baseline User",
            hashed_password=hash_password(PASSWORD),
            is_active=True,
        )
    )

    schedule = WorkingSchedule(
        organization_id=org.id, name="Standard", code="STD", schedule_type=str(ScheduleType.FIXED)
    )
    for weekday in range(7):
        working = weekday < 5
        schedule.days.append(
            WorkingScheduleDay(
                weekday=weekday,
                is_working_day=working,
                start_time=time(9, 30) if working else None,
                end_time=time(18, 30) if working else None,
                break_minutes=60 if working else 0,
            )
        )
    from decimal import Decimal as D

    schedule.weekly_hours = D("40")
    db.add(schedule)
    db.flush()

    structure = SalaryStructure(
        organization_id=org.id, name="Regular", code="REGULAR", currency="INR", active=True
    )
    structure.rules = [
        SalaryRule(
            code="BASIC", name="Basic", category=str(RuleCategory.BASIC), sequence=10,
            computation_type=str(ComputationType.FORMULA),
            formula="monthly_wage * (worked_days / working_days)", active=True,
        ),
        SalaryRule(
            code="GROSS", name="Gross", category=str(RuleCategory.GROSS), sequence=20,
            computation_type=str(ComputationType.FORMULA), formula="basic", active=True,
        ),
        SalaryRule(
            code="NET", name="Net", category=str(RuleCategory.NET), sequence=30,
            computation_type=str(ComputationType.FORMULA), formula="gross", active=True,
        ),
    ]
    db.add(structure)
    db.flush()

    employee = Employee(
        organization_id=org.id,
        employee_code="EMP-3001",
        first_name="Wiz",
        last_name="Ard",
        email="wiz.ard@test.com",
        hire_date=date(2024, 1, 1),
        department="Engineering",
        job_position="Engineer",
        employee_type=str(EmployeeType.FULL_TIME),
        status=str(EmployeeStatus.ACTIVE),
        bank_account_number="ACC999",
        bank_identifier="IFSC999",
        working_schedule_id=schedule.id,
    )
    db.add(employee)
    db.flush()

    contract = Contract(
        organization_id=org.id,
        employee_id=employee.id,
        contract_number="CTR-3001",
        start_date=date(2024, 1, 1),
        wage=D("50000"),
        wage_type=str(WageType.MONTHLY),
        employment_type=str(EmployeeType.FULL_TIME),
        salary_structure_id=structure.id,
        working_schedule_id=schedule.id,
        status=str(ContractStatus.ACTIVE),
    )
    db.add(contract)
    db.commit()

    db.close()

    with TestClient(fastapi_app) as c:
        yield c

    fastapi_app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def auth_headers(client: TestClient, role) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": f"{str(role).lower()}@test.com", "password": PASSWORD},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['data']['token']['access_token']}"}


# Sentinel for the no-role baseline user seeded above (there is no
# EMPLOYEE role - self-service is a baseline every user gets, not a role).
BASELINE_USER = "employee"

PERIOD = {"period_start": "2025-04-01", "period_end": "2025-04-30"}


# -- eligibility -------------------------------------------------------------


def test_eligibility_preview_requires_payrun_create(client):
    resp = client.get(
        "/api/v1/payruns/eligibility",
        params=PERIOD,
        headers=auth_headers(client, BASELINE_USER),
    )
    assert resp.status_code == 403  # baseline (no role) user cannot create payruns


def test_eligibility_preview_returns_the_seeded_employee(client):
    resp = client.get(
        "/api/v1/payruns/eligibility",
        params=PERIOD,
        headers=auth_headers(client, RoleName.HR_PAYROLL_MANAGER),
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["total_active_employees"] == 1
    assert len(data["eligible"]) == 1
    assert data["eligible"][0]["employee_code"] == "EMP-3001"


def test_eligibility_preview_denied_for_self_service_payroll_user(client):
    """HR_PAYROLL_USER is purely self-service now - no org-wide payroll ops."""
    resp = client.get(
        "/api/v1/payruns/eligibility",
        params=PERIOD,
        headers=auth_headers(client, RoleName.HR_PAYROLL_USER),
    )
    assert resp.status_code == 403


# -- full wizard flow, role by role -------------------------------------------


def test_wizard_rejects_creation_without_permission(client):
    resp = client.post(
        "/api/v1/payruns",
        headers=auth_headers(client, BASELINE_USER),
        json={
            "name": "April Payroll",
            "salary_structure_id": "00000000-0000-0000-0000-000000000000",
            **PERIOD,
        },
    )
    assert resp.status_code == 403


def test_payrun_read_requires_permission(client):
    resp = client.get(
        "/api/v1/payruns", headers=auth_headers(client, BASELINE_USER)
    )
    assert resp.status_code == 403


def test_payrun_validate_requires_manager_role(client):
    """HR_PAYROLL_MANAGER can draft, compute, validate and pay end to end;
    a self-service HR_PAYROLL_USER (no org-wide payroll-ops permissions)
    is denied at every one of those steps."""
    user_headers = auth_headers(client, RoleName.HR_PAYROLL_USER)
    manager_headers = auth_headers(client, RoleName.HR_PAYROLL_MANAGER)

    eligibility = client.get(
        "/api/v1/payruns/eligibility", params=PERIOD, headers=manager_headers
    ).json()["data"]
    contract_number = eligibility["eligible"][0]["contract_number"]
    assert contract_number == "CTR-3001"

    # No /salary-structures router exists yet, so resolve the fixture's
    # single seeded structure directly via the overridden session.
    from app.core.database import get_db as _get_db

    override = fastapi_app.dependency_overrides[_get_db]
    db_gen = override()
    db = next(db_gen)
    try:
        structure = db.query(SalaryStructure).filter_by(code="REGULAR").first()
        structure_id = str(structure.id)
    finally:
        db_gen.close()

    create_denied = client.post(
        "/api/v1/payruns",
        headers=user_headers,
        json={"name": "April Payroll", "salary_structure_id": structure_id, **PERIOD},
    )
    assert create_denied.status_code == 403

    create_resp = client.post(
        "/api/v1/payruns",
        headers=manager_headers,
        json={"name": "April Payroll", "salary_structure_id": structure_id, **PERIOD},
    )
    assert create_resp.status_code == 201
    payrun_id = create_resp.json()["data"]["id"]

    compute_denied = client.post(
        f"/api/v1/payruns/{payrun_id}/compute", headers=user_headers
    )
    assert compute_denied.status_code == 403

    compute_resp = client.post(
        f"/api/v1/payruns/{payrun_id}/compute", headers=manager_headers
    )
    assert compute_resp.status_code == 200
    assert compute_resp.json()["data"]["generated"] == 1

    denied = client.post(f"/api/v1/payruns/{payrun_id}/validate", headers=user_headers)
    assert denied.status_code == 403

    allowed = client.post(f"/api/v1/payruns/{payrun_id}/validate", headers=manager_headers)
    assert allowed.status_code == 200
    assert allowed.json()["data"]["status"] == "VALIDATED"

    pay_denied = client.post(
        f"/api/v1/payruns/{payrun_id}/mark-paid", headers=user_headers, json={}
    )
    assert pay_denied.status_code == 403

    pay_allowed = client.post(
        f"/api/v1/payruns/{payrun_id}/mark-paid", headers=manager_headers, json={}
    )
    assert pay_allowed.status_code == 200
    assert pay_allowed.json()["data"]["status"] == "PAID"


# -- payroll: simulate / anomalies / explain ---------------------------------


def test_simulate_requires_permission(client):
    resp = client.post(
        "/api/v1/payroll/simulate",
        headers=auth_headers(client, BASELINE_USER),
        json={
            "employee_id": "00000000-0000-0000-0000-000000000000",
            **PERIOD,
        },
    )
    assert resp.status_code == 403


def test_simulate_returns_baseline_and_delta(client):
    headers = auth_headers(client, RoleName.HR_PAYROLL_MANAGER)
    eligibility = client.get(
        "/api/v1/payruns/eligibility", params=PERIOD, headers=headers
    ).json()["data"]
    employee_id = eligibility["eligible"][0]["employee_id"]

    resp = client.post(
        "/api/v1/payroll/simulate",
        headers=headers,
        json={"employee_id": employee_id, "override_wage": 80000, **PERIOD},
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["simulated"]["totals"]["basic"] == "80000.00"
    assert data["baseline"]["totals"]["basic"] == "50000.00"


def test_anomalies_endpoint_requires_report_read(client):
    resp = client.get(
        "/api/v1/payroll/anomalies",
        params=PERIOD,
        headers=auth_headers(client, BASELINE_USER),
    )
    assert resp.status_code == 403


def test_anomalies_endpoint_returns_empty_for_normal_payroll(client):
    resp = client.get(
        "/api/v1/payroll/anomalies",
        params=PERIOD,
        headers=auth_headers(client, RoleName.HR_MANAGER),
    )
    assert resp.status_code == 200
    assert resp.json()["data"] == []
