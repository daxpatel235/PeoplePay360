"""Comprehensive 4-Role Architecture Integration Tests.

Validates end-to-end authorization rules across:
1. ADMIN (full system access)
2. HR_MANAGER (people/recruitment/leave approval; forbidden from payroll runs, calculation, finalization)
3. HR_PAYROLL_MANAGER (payroll calculations/payruns/structures; forbidden from leave approvals, recruitment)
4. USER (self-service only; strictly forbidden from other employees' data and administrative actions)
"""

from __future__ import annotations

import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.permissions import ALL_PERMISSIONS, PERMISSION_DESCRIPTIONS, ROLE_PERMISSIONS
from app.core.security import create_access_token, hash_password
import app.models  # noqa: F401 - registers all tables on Base
from app.main import app as fastapi_app
from app.models.auth import Organization, Permission, Role, User
from app.models.enums import EmployeeStatus, EmployeeType, RoleName, ScheduleType
from app.models.hr import Employee, TimeOffRequest, TimeOffType, WorkingSchedule
from app.models.payroll import Payrun, SalaryStructure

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
    org = Organization(name="Role Test Org", slug="role-test-org", is_active=True)
    db.add(org)
    db.flush()

    # Seed permissions
    perms = {}
    for code in sorted(ALL_PERMISSIONS):
        p = Permission(code=code, description=PERMISSION_DESCRIPTIONS.get(code, code))
        db.add(p)
        perms[code] = p
    db.flush()

    # Seed roles
    roles = {}
    for role_name, codes in ROLE_PERMISSIONS.items():
        r = Role(name=str(role_name), description=f"{role_name} test role")
        r.permissions = [perms[c] for c in sorted(codes)]
        db.add(r)
        roles[str(role_name)] = r
    db.flush()

    # Seed users for each role
    admin_user = User(
        organization_id=org.id,
        email="admin@test.com",
        hashed_password=hash_password(PASSWORD),
        full_name="Admin User",
        is_active=True,
    )
    admin_user.roles = [roles[RoleName.ADMIN]]

    hr_user = User(
        organization_id=org.id,
        email="hr@test.com",
        hashed_password=hash_password(PASSWORD),
        full_name="HR Manager User",
        is_active=True,
    )
    hr_user.roles = [roles[RoleName.HR_MANAGER]]

    payroll_user = User(
        organization_id=org.id,
        email="payroll@test.com",
        hashed_password=hash_password(PASSWORD),
        full_name="Payroll Manager User",
        is_active=True,
    )
    payroll_user.roles = [roles[RoleName.HR_PAYROLL_MANAGER]]

    normal_user = User(
        organization_id=org.id,
        email="user@test.com",
        hashed_password=hash_password(PASSWORD),
        full_name="Normal User",
        is_active=True,
    )
    normal_user.roles = [roles[RoleName.USER]]

    other_user = User(
        organization_id=org.id,
        email="other@test.com",
        hashed_password=hash_password(PASSWORD),
        full_name="Other Employee User",
        is_active=True,
    )
    other_user.roles = [roles[RoleName.USER]]

    db.add_all([admin_user, hr_user, payroll_user, normal_user, other_user])
    db.flush()

    # Seed working schedule
    schedule = WorkingSchedule(
        organization_id=org.id,
        name="Standard 9-6",
        code="STD-TEST",
        schedule_type=ScheduleType.FIXED,
    )
    db.add(schedule)
    db.flush()

    # Seed salary structure
    structure = SalaryStructure(
        organization_id=org.id,
        name="Standard Structure",
        code="STD-SALARY",
        active=True,
    )
    db.add(structure)
    db.flush()

    # Seed employee 1 (linked to normal_user)
    emp1 = Employee(
        organization_id=org.id,
        employee_code="EMP001",
        first_name="Rahul",
        last_name="Patel",
        email="user@test.com",
        hire_date=date(2024, 1, 1),
        department="Engineering",
        job_position="Software Engineer",
        status=EmployeeStatus.ACTIVE,
        employee_type=EmployeeType.FULL_TIME,
        user_id=normal_user.id,
        working_schedule_id=schedule.id,
    )

    # Seed employee 2 (linked to other_user)
    emp2 = Employee(
        organization_id=org.id,
        employee_code="EMP002",
        first_name="Priya",
        last_name="Sharma",
        email="other@test.com",
        hire_date=date(2024, 1, 1),
        department="Product",
        job_position="Product Manager",
        status=EmployeeStatus.ACTIVE,
        employee_type=EmployeeType.FULL_TIME,
        user_id=other_user.id,
        working_schedule_id=schedule.id,
    )
    db.add_all([emp1, emp2])
    db.flush()

    # Seed leave type and a pending leave request
    leave_type = TimeOffType(
        organization_id=org.id,
        name="Casual Leave",
        code="CL",
        active=True,
    )
    db.add(leave_type)
    db.flush()

    leave_req = TimeOffRequest(
        employee_id=emp1.id,
        time_off_type_id=leave_type.id,
        start_date=date(2026, 10, 1),
        end_date=date(2026, 10, 2),
        duration=2.0,
        status="SUBMITTED",
    )
    db.add(leave_req)
    db.flush()

    # Seed a draft payrun
    payrun = Payrun(
        organization_id=org.id,
        name="September 2026",
        reference="PR-2026-09",
        salary_structure_id=structure.id,
        period_start=date(2026, 9, 1),
        period_end=date(2026, 9, 30),
        status="DRAFT",
    )
    db.add(payrun)
    db.commit()

    tokens = {
        "admin": create_access_token(str(admin_user.id)),
        "hr": create_access_token(str(hr_user.id)),
        "payroll": create_access_token(str(payroll_user.id)),
        "user": create_access_token(str(normal_user.id)),
        "other": create_access_token(str(other_user.id)),
    }

    client = TestClient(fastapi_app)
    client.tokens = tokens
    client.data = {
        "emp1_id": str(emp1.id),
        "emp2_id": str(emp2.id),
        "leave_req_id": str(leave_req.id),
        "payrun_id": str(payrun.id),
        "structure_id": str(structure.id),
    }

    try:
        yield client
    finally:
        fastapi_app.dependency_overrides.clear()


def auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# --------------------------------------------------------------------------
# 1. ADMIN Tests
# --------------------------------------------------------------------------

def test_admin_has_full_access(client):
    headers = auth_header(client.tokens["admin"])
    # Admin can list audit logs (an admin-only surface)
    res = client.get("/api/v1/audit-logs", headers=headers)
    assert res.status_code == 200

    # Admin can list employees
    res = client.get("/api/v1/employees", headers=headers)
    assert res.status_code == 200

    # Admin can list payruns
    res = client.get("/api/v1/payruns", headers=headers)
    assert res.status_code == 200

    # Admin can compute payrun
    payrun_id = client.data["payrun_id"]
    res = client.post(f"/api/v1/payruns/{payrun_id}/compute", headers=headers)
    assert res.status_code == 200

    # Admin can approve leave
    leave_id = client.data["leave_req_id"]
    res = client.post(f"/api/v1/time-off/{leave_id}/approve", headers=headers)
    assert res.status_code == 200


# --------------------------------------------------------------------------
# 2. HR_MANAGER Tests
# --------------------------------------------------------------------------

def test_hr_manager_can_access_people_side(client):
    headers = auth_header(client.tokens["hr"])
    # Allowed to list employees
    res = client.get("/api/v1/employees", headers=headers)
    assert res.status_code == 200

    # Allowed to read recruitment jobs
    res = client.get("/api/v1/recruitment/jobs", headers=headers)
    assert res.status_code == 200

    # Allowed to create job position
    res = client.post(
        "/api/v1/recruitment/jobs",
        headers=headers,
        json={"title": "HR Specialist", "department": "HR", "openings": 1},
    )
    assert res.status_code == 201

    # Allowed to approve time-off
    leave_id = client.data["leave_req_id"]
    res = client.post(f"/api/v1/time-off/{leave_id}/approve", headers=headers)
    assert res.status_code == 200


def test_hr_manager_forbidden_from_payroll_actions(client):
    headers = auth_header(client.tokens["hr"])
    payrun_id = client.data["payrun_id"]

    # FORBIDDEN from computing payroll
    res = client.post(f"/api/v1/payruns/{payrun_id}/compute", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from creating a payrun
    res = client.post(
        "/api/v1/payruns",
        headers=headers,
        json={
            "name": "Oct 2026",
            "salary_structure_id": client.data["structure_id"],
            "period_start": "2026-10-01",
            "period_end": "2026-10-31",
        },
    )
    assert res.status_code == 403

    # FORBIDDEN from creating salary structures
    res = client.post(
        "/api/v1/salary-structures",
        headers=headers,
        json={"name": "New Structure", "code": "NEW-STR"},
    )
    assert res.status_code == 403

    # FORBIDDEN from viewing system audit log
    res = client.get("/api/v1/audit-logs", headers=headers)
    assert res.status_code == 403


# --------------------------------------------------------------------------
# 3. HR_PAYROLL_MANAGER Tests
# --------------------------------------------------------------------------

def test_hr_payroll_manager_can_access_payroll_actions(client):
    headers = auth_header(client.tokens["payroll"])
    payrun_id = client.data["payrun_id"]

    # Allowed to compute payroll
    res = client.post(f"/api/v1/payruns/{payrun_id}/compute", headers=headers)
    assert res.status_code == 200

    # Allowed to list payruns
    res = client.get("/api/v1/payruns", headers=headers)
    assert res.status_code == 200

    # Allowed to list salary structures
    res = client.get("/api/v1/salary-structures", headers=headers)
    assert res.status_code == 200


def test_hr_payroll_manager_forbidden_from_hr_actions(client):
    headers = auth_header(client.tokens["payroll"])
    leave_id = client.data["leave_req_id"]

    # FORBIDDEN from approving time-off
    res = client.post(f"/api/v1/time-off/{leave_id}/approve", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from refusing time-off
    res = client.post(
        f"/api/v1/time-off/{leave_id}/refuse",
        headers=headers,
        json={"reason": "Denied"},
    )
    assert res.status_code == 403

    # FORBIDDEN from recruitment jobs management
    res = client.get("/api/v1/recruitment/jobs", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from creating employees (people writing)
    res = client.post(
        "/api/v1/employees",
        headers=headers,
        json={
            "first_name": "Test",
            "last_name": "Person",
            "email": "test.person@test.com",
            "hire_date": "2026-01-01",
            "department": "Engineering",
            "job_position": "Developer",
        },
    )
    assert res.status_code == 403

    # FORBIDDEN from system audit logs
    res = client.get("/api/v1/audit-logs", headers=headers)
    assert res.status_code == 403


# --------------------------------------------------------------------------
# 4. USER (Self-Service) Tests & Ownership Enforcement
# --------------------------------------------------------------------------

def test_user_can_access_own_data(client):
    headers = auth_header(client.tokens["user"])
    emp1_id = client.data["emp1_id"]

    # Allowed to view own employee record via /me/employee
    res = client.get("/api/v1/me/employee", headers=headers)
    assert res.status_code == 200

    # Allowed to view own employee record via employee_id
    res = client.get(f"/api/v1/employees/{emp1_id}", headers=headers)
    assert res.status_code == 200
    assert res.json()["data"]["email"] == "user@test.com"

    # Allowed to list own documents
    res = client.get(f"/api/v1/documents?employee_id={emp1_id}", headers=headers)
    assert res.status_code == 200

    # Allowed to check own notifications
    res = client.get("/api/v1/notifications", headers=headers)
    assert res.status_code == 200


def test_user_forbidden_from_other_employees_data_and_admin(client):
    headers = auth_header(client.tokens["user"])
    emp2_id = client.data["emp2_id"]

    # FORBIDDEN from reading another employee's profile
    res = client.get(f"/api/v1/employees/{emp2_id}", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from listing employee directory
    res = client.get("/api/v1/employees", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from reading another employee's documents
    res = client.get(f"/api/v1/documents?employee_id={emp2_id}", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from computing payruns
    payrun_id = client.data["payrun_id"]
    res = client.post(f"/api/v1/payruns/{payrun_id}/compute", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from approving time-off
    leave_id = client.data["leave_req_id"]
    res = client.post(f"/api/v1/time-off/{leave_id}/approve", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from the employee directory (another employee's data)
    res = client.get("/api/v1/employees", headers=headers)
    assert res.status_code == 403

    # FORBIDDEN from audit logs
    res = client.get("/api/v1/audit-logs", headers=headers)
    assert res.status_code == 403
