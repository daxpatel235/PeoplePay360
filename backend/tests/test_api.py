"""API integration tests: auth, RBAC enforcement, employee endpoints."""

from __future__ import annotations

from datetime import date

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
from app.models.enums import EmployeeStatus, EmployeeType, RoleName, ScheduleType
from app.models.hr import Employee, WorkingSchedule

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

    # Seed RBAC + one user per role + a couple of employees.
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

    db.add(
        WorkingSchedule(
            organization_id=org.id,
            name="Standard",
            code="STD",
            schedule_type=str(ScheduleType.FIXED),
        )
    )

    for i in range(3):
        db.add(
            Employee(
                organization_id=org.id,
                employee_code=f"EMP-200{i}",
                first_name=f"Test{i}",
                last_name="Person",
                email=f"test{i}@test.com",
                hire_date=date(2024, 1, 1),
                department="Engineering" if i < 2 else "Sales",
                job_position="Engineer",
                employee_type=str(EmployeeType.FULL_TIME),
                status=str(EmployeeStatus.ACTIVE),
                bank_account_number="ACC123" if i == 0 else None,
                bank_identifier="IFSC001" if i == 0 else None,
            )
        )
    db.commit()
    db.close()

    with TestClient(fastapi_app) as c:
        yield c

    fastapi_app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


# Sentinel for the no-role baseline user seeded above (there is no
# EMPLOYEE role - self-service is a baseline every user gets, not a role).
BASELINE_USER = "employee"


def auth_headers(client: TestClient, role: RoleName | str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": f"{str(role).lower()}@test.com", "password": PASSWORD},
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['data']['token']['access_token']}"}


# -- health / auth ---------------------------------------------------------


def test_health(client):
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"


def test_login_success_returns_token_and_permissions(client):
    """Admin is the unlimited role, so its token carries every permission."""
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@test.com", "password": PASSWORD},
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["token"]["access_token"]
    assert data["user"]["roles"][0]["name"] == "ADMIN"
    assert len(data["user"]["permissions"]) == len(ALL_PERMISSIONS)


def test_login_as_hr_manager_returns_the_people_permission_set(client):
    """The peers are scoped, not unlimited: an HR Manager gets leave
    approval but not payroll execution."""
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "hr_manager@test.com", "password": PASSWORD},
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    permissions = set(data["user"]["permissions"])

    assert data["user"]["roles"][0]["name"] == "HR_MANAGER"
    assert "timeoff:approve" in permissions
    assert "payrun:compute" not in permissions
    assert "role:manage" not in permissions


def test_login_wrong_password_is_401(client):
    resp = client.post(
        "/api/v1/auth/login", json={"email": "hr_manager@test.com", "password": "nope"}
    )
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "UNAUTHENTICATED"


def test_login_unknown_email_is_401_without_enumeration(client):
    resp = client.post(
        "/api/v1/auth/login", json={"email": "nobody@test.com", "password": PASSWORD}
    )
    assert resp.status_code == 401
    assert resp.json()["error"]["message"] == "Incorrect email or password."


def test_me_requires_authentication(client):
    assert client.get("/api/v1/auth/me").status_code == 401


def test_invalid_token_rejected(client):
    resp = client.get(
        "/api/v1/employees", headers={"Authorization": "Bearer not-a-token"}
    )
    assert resp.status_code == 401


# -- RBAC ------------------------------------------------------------------


@pytest.mark.parametrize(
    "role,expected",
    [
        (RoleName.ADMIN, 200),
        (RoleName.HR_MANAGER, 200),
        # Reads the directory because payroll is computed from it, even
        # though it cannot change a single employee record.
        (RoleName.HR_PAYROLL_MANAGER, 200),
        (RoleName.HR_PAYROLL_USER, 403),  # purely self-service, no org-wide read
        (BASELINE_USER, 403),  # self-service cannot list the directory
    ],
)
def test_employee_list_rbac(client, role, expected):
    resp = client.get("/api/v1/employees", headers=auth_headers(client, role))
    assert resp.status_code == expected


@pytest.mark.parametrize(
    "role,expected",
    [
        (RoleName.ADMIN, 201),
        (RoleName.HR_MANAGER, 201),
        # Employees are people, so hiring is HR's call - not payroll's.
        (RoleName.HR_PAYROLL_MANAGER, 403),
        (RoleName.HR_PAYROLL_USER, 403),
        (BASELINE_USER, 403),
    ],
)
def test_employee_create_rbac(client, role, expected):
    resp = client.post(
        "/api/v1/employees",
        headers=auth_headers(client, role),
        json={
            "first_name": "New",
            "last_name": f"Hire{role}",
            "email": f"new.{str(role).lower()}@test.com",
            "hire_date": "2025-01-01",
            "department": "Engineering",
            "job_position": "Engineer",
        },
    )
    assert resp.status_code == expected


def test_employee_archive_requires_permission_and_is_reversible(client):
    """There is no employee DELETE - archiving replaces it, and restores."""
    headers = auth_headers(client, RoleName.HR_MANAGER)
    listing = client.get("/api/v1/employees", headers=headers).json()["data"]
    target = listing["items"][0]["id"]

    denied = client.post(
        f"/api/v1/employees/{target}/archive",
        headers=auth_headers(client, BASELINE_USER),
        json={},
    )
    assert denied.status_code == 403

    archived = client.post(
        f"/api/v1/employees/{target}/archive", headers=headers, json={"reason": "Left"}
    )
    assert archived.status_code == 200, archived.text
    assert archived.json()["data"]["is_archived"] is True

    # Out of the default directory, still on the Archived tab, still restorable.
    active_ids = {
        e["id"] for e in client.get("/api/v1/employees", headers=headers).json()["data"]["items"]
    }
    assert target not in active_ids
    archived_ids = {
        e["id"]
        for e in client.get("/api/v1/employees?archived=true", headers=headers)
        .json()["data"]["items"]
    }
    assert target in archived_ids

    restored = client.post(f"/api/v1/employees/{target}/restore", headers=headers)
    assert restored.status_code == 200, restored.text
    assert restored.json()["data"]["is_archived"] is False


def test_employee_api_has_no_delete_endpoint(client):
    """The policy, asserted: nothing operational is destroyed by this API."""
    headers = auth_headers(client, RoleName.ADMIN)
    listing = client.get("/api/v1/employees", headers=headers).json()["data"]
    target = listing["items"][0]["id"]

    resp = client.delete(f"/api/v1/employees/{target}", headers=headers)
    assert resp.status_code == 405


def test_permission_denied_reports_missing_codes(client):
    resp = client.get("/api/v1/employees", headers=auth_headers(client, BASELINE_USER))
    body = resp.json()["error"]
    assert body["code"] == "FORBIDDEN"
    assert "employee:read" in body["details"]["missing"]


# -- employee endpoints ----------------------------------------------------


def test_employee_pagination_and_search(client):
    headers = auth_headers(client, RoleName.HR_MANAGER)

    page = client.get("/api/v1/employees?page=1&page_size=2", headers=headers).json()["data"]
    assert page["total"] == 3
    assert len(page["items"]) == 2
    assert page["total_pages"] == 2

    found = client.get("/api/v1/employees?search=Test1", headers=headers).json()["data"]
    assert found["total"] == 1
    assert found["items"][0]["first_name"] == "Test1"

    filtered = client.get(
        "/api/v1/employees?department=Sales", headers=headers
    ).json()["data"]
    assert filtered["total"] == 1


def test_employee_create_duplicate_email_conflicts(client):
    headers = auth_headers(client, RoleName.HR_MANAGER)
    payload = {
        "first_name": "Dup",
        "last_name": "Licate",
        "email": "test0@test.com",  # already seeded
        "hire_date": "2025-01-01",
        "department": "Engineering",
        "job_position": "Engineer",
    }
    resp = client.post("/api/v1/employees", headers=headers, json=payload)
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "CONFLICT"


def test_employee_overview_shape(client):
    headers = auth_headers(client, RoleName.HR_MANAGER)
    listing = client.get("/api/v1/employees", headers=headers).json()["data"]
    emp_id = listing["items"][0]["id"]

    data = client.get(f"/api/v1/employees/{emp_id}/overview", headers=headers).json()["data"]
    for key in (
        "employee",
        "active_contract",
        "contracts_count",
        "attendance_summary",
        "time_off_summary",
        "allocation_summary",
        "payroll_summary",
        "latest_payslip",
        "warnings",
    ):
        assert key in data


def test_overview_warns_about_missing_bank_details(client):
    headers = auth_headers(client, RoleName.HR_MANAGER)
    listing = client.get("/api/v1/employees?search=Test1", headers=headers).json()["data"]
    emp_id = listing["items"][0]["id"]

    data = client.get(f"/api/v1/employees/{emp_id}/overview", headers=headers).json()["data"]
    codes = {w["code"] for w in data["warnings"]}
    assert "MISSING_BANK_DETAILS" in codes


def test_unknown_employee_returns_404(client):
    headers = auth_headers(client, RoleName.HR_MANAGER)
    resp = client.get(
        "/api/v1/employees/00000000-0000-0000-0000-000000000000", headers=headers
    )
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "NOT_FOUND"


def test_validation_error_shape(client):
    resp = client.post(
        "/api/v1/employees",
        headers=auth_headers(client, RoleName.HR_MANAGER),
        json={"first_name": "X", "email": "not-an-email"},
    )
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "VALIDATION_ERROR"


# -- working schedules -------------------------------------------------------


def test_list_working_schedules_returns_seeded_schedule(client):
    resp = client.get(
        "/api/v1/working-schedules", headers=auth_headers(client, RoleName.HR_MANAGER)
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert any(s["code"] == "STD" for s in data)


def test_list_working_schedules_requires_permission(client):
    resp = client.get(
        "/api/v1/working-schedules", headers=auth_headers(client, BASELINE_USER)
    )
    assert resp.status_code == 403


# --------------------------------------------------------------------------
# Product-wide policy guards
# --------------------------------------------------------------------------


def test_api_exposes_no_destructive_delete_endpoints():
    """The no-delete policy, asserted against the live route table.

    This product never destroys operational records: employees, contracts,
    schedules, attendance, leave types, allocations, salary structures and
    rules are archived, cancelled, terminated or deactivated instead - all
    reversible and audited (see app.services.archive_service).

    There are no DELETE endpoints at all. If a new one appears here, it
    needs an archive/cancel/deactivate action instead.
    """
    from app.main import app

    deletes = {
        route.path
        for route in app.routes
        if getattr(route, "methods", None) and "DELETE" in route.methods
    }
    assert deletes == set(), (
        f"Unexpected DELETE endpoint(s): {sorted(deletes)}. Operational records "
        f"must be archived, not deleted."
    )


def test_every_role_has_a_coherent_permission_set():
    """Guards the role model itself: the two peers must stay disjoint on
    write authority, and only Admin may hold administration codes."""
    from app.core.permissions import (
        ADMIN_PERMS,
        ALL_PERMISSIONS,
        HR_MANAGER_PERMS,
        HR_PAYROLL_MANAGER_PERMS,
        HR_PAYROLL_USER_PERMS,
        P,
    )

    # Admin is unlimited.
    assert ADMIN_PERMS == ALL_PERMISSIONS

    # HR runs people; payroll runs money. Neither does the other's job.
    assert P.TIMEOFF_APPROVE in HR_MANAGER_PERMS
    assert P.TIMEOFF_APPROVE not in HR_PAYROLL_MANAGER_PERMS
    assert P.CONTRACT_UPDATE in HR_MANAGER_PERMS
    assert P.CONTRACT_UPDATE not in HR_PAYROLL_MANAGER_PERMS
    assert P.PAYRUN_PAY in HR_PAYROLL_MANAGER_PERMS
    assert P.PAYRUN_PAY not in HR_MANAGER_PERMS
    assert P.SALARY_RULE_UPDATE in HR_PAYROLL_MANAGER_PERMS
    assert P.SALARY_RULE_UPDATE not in HR_MANAGER_PERMS

    # Each peer can still read across the line, so no screen 403s on load.
    for peer in (HR_MANAGER_PERMS, HR_PAYROLL_MANAGER_PERMS):
        assert P.EMPLOYEE_READ in peer
        assert P.PAYRUN_READ in peer

    # Administration belongs to Admin alone.
    for code in (P.USER_MANAGE, P.ROLE_MANAGE, P.SYSTEM_ADMIN, P.AUDIT_READ):
        assert code not in HR_MANAGER_PERMS
        assert code not in HR_PAYROLL_MANAGER_PERMS

    # The self-service tier sees only its own data: every code it holds is
    # scoped to the acting user (own:* or the granular *.self form).
    assert all(
        c.startswith("own:") or c.endswith(".self") for c in HR_PAYROLL_USER_PERMS
    )
