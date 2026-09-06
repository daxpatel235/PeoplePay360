"""API integration tests for the self-service "My Workspace" screens
(/me/*) and the manager's time-off approval queue (/time-off/*)."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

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
    AllocationStatus,
    EmployeeStatus,
    EmployeeType,
    RoleName,
    TimeOffUnit,
)
from app.models.hr import Employee, TimeOffAllocation, TimeOffType

PASSWORD = "Password123!"
TODAY = date.today()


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

    roles = {}
    for role_name, codes in ROLE_PERMISSIONS.items():
        role = Role(name=str(role_name), description=f"{role_name}")
        role.permissions = [perms[c] for c in sorted(codes)]
        db.add(role)
        roles[str(role_name)] = role
    db.flush()

    manager = User(
        organization_id=org.id,
        email="manager@test.com",
        full_name="Priya Manager",
        hashed_password=hash_password(PASSWORD),
        is_active=True,
    )
    # Leave approval is a people decision, so the approving manager in these
    # tests is the HR Manager - the Payroll Manager has no timeoff:approve.
    manager.roles = [roles[RoleName.HR_MANAGER]]
    db.add(manager)
    db.flush()

    payroll_user_account = User(
        organization_id=org.id,
        email="payrolluser@test.com",
        full_name="Uday User",
        hashed_password=hash_password(PASSWORD),
        is_active=True,
        managed_by_id=manager.id,
    )
    payroll_user_account.roles = [roles[RoleName.HR_PAYROLL_USER]]
    db.add(payroll_user_account)
    db.flush()

    unlinked_user = User(
        organization_id=org.id,
        email="unlinked@test.com",
        full_name="No Employee",
        hashed_password=hash_password(PASSWORD),
        is_active=True,
        managed_by_id=manager.id,
    )
    unlinked_user.roles = [roles[RoleName.HR_PAYROLL_USER]]
    db.add(unlinked_user)
    db.flush()

    employee = Employee(
        organization_id=org.id,
        employee_code="EMP-9001",
        first_name="Uday",
        last_name="User",
        email="uday.employee@test.com",
        hire_date=date(2024, 1, 1),
        department="Engineering",
        job_position="Engineer",
        employee_type=str(EmployeeType.FULL_TIME),
        status=str(EmployeeStatus.ACTIVE),
        user_id=payroll_user_account.id,
    )
    db.add(employee)
    db.flush()

    leave_type = TimeOffType(
        organization_id=org.id,
        name="Paid Time Off",
        code="PTO",
        unit=str(TimeOffUnit.DAYS),
        requires_allocation=True,
        requires_approval=True,
        payroll_integration=True,
        is_paid=True,
        active=True,
    )
    db.add(leave_type)
    db.flush()

    db.add(
        TimeOffAllocation(
            employee_id=employee.id,
            time_off_type_id=leave_type.id,
            allocated_amount=Decimal("10"),
            taken_amount=Decimal("0"),
            validity_start=date(TODAY.year, 1, 1),
            validity_end=date(TODAY.year, 12, 31),
            status=str(AllocationStatus.CONFIRMED),
        )
    )
    db.commit()
    db.close()

    with TestClient(fastapi_app) as c:
        yield c

    fastapi_app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def auth_headers(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/login", json={"email": email, "password": PASSWORD}
    )
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['data']['token']['access_token']}"}


# -- my profile ----------------------------------------------------------


def test_get_my_employee_returns_own_record(client):
    headers = auth_headers(client, "payrolluser@test.com")
    resp = client.get("/api/v1/me/employee", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["data"]["employee_code"] == "EMP-9001"


def test_get_my_employee_without_link_returns_404(client):
    headers = auth_headers(client, "unlinked@test.com")
    resp = client.get("/api/v1/me/employee", headers=headers)
    assert resp.status_code == 404


def test_update_my_employee_updates_contact_fields(client):
    headers = auth_headers(client, "payrolluser@test.com")
    resp = client.patch(
        "/api/v1/me/employee", headers=headers, json={"phone": "+91 90000 00000", "city": "Pune"}
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["phone"] == "+91 90000 00000"
    assert data["city"] == "Pune"


def test_update_my_employee_ignores_employment_fields(client):
    """OwnProfileUpdate's schema simply has no such fields - Pydantic drops
    the unknown key, so it never reaches EmployeeService.update()."""
    headers = auth_headers(client, "payrolluser@test.com")
    resp = client.patch(
        "/api/v1/me/employee", headers=headers, json={"department": "Finance"}
    )
    assert resp.status_code == 200
    assert resp.json()["data"]["department"] == "Engineering"


def test_get_my_manager_returns_assigned_manager(client):
    headers = auth_headers(client, "payrolluser@test.com")
    resp = client.get("/api/v1/me/manager", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["data"]["full_name"] == "Priya Manager"


# -- my time off -----------------------------------------------------------


def test_submit_and_list_my_time_off(client):
    headers = auth_headers(client, "payrolluser@test.com")
    types_resp = client.get("/api/v1/me/time-off-types", headers=headers)
    type_id = types_resp.json()["data"][0]["id"]

    start = (TODAY + timedelta(days=5)).isoformat()
    end = (TODAY + timedelta(days=6)).isoformat()
    create_resp = client.post(
        "/api/v1/me/time-off",
        headers=headers,
        json={"time_off_type_id": type_id, "start_date": start, "end_date": end, "reason": "Trip"},
    )
    assert create_resp.status_code == 200
    assert create_resp.json()["data"]["status"] == "SUBMITTED"

    list_resp = client.get("/api/v1/me/time-off", headers=headers)
    assert len(list_resp.json()["data"]) == 1


# -- manager approval queue --------------------------------------------------


def test_manager_sees_and_approves_pending_request(client):
    user_headers = auth_headers(client, "payrolluser@test.com")
    manager_headers = auth_headers(client, "manager@test.com")

    type_id = client.get("/api/v1/me/time-off-types", headers=user_headers).json()["data"][0]["id"]
    start = (TODAY + timedelta(days=5)).isoformat()
    create_resp = client.post(
        "/api/v1/me/time-off",
        headers=user_headers,
        json={"time_off_type_id": type_id, "start_date": start, "end_date": start},
    )
    request_id = create_resp.json()["data"]["id"]

    pending_resp = client.get("/api/v1/time-off/pending", headers=manager_headers)
    assert pending_resp.status_code == 200
    assert len(pending_resp.json()["data"]) == 1

    approve_resp = client.post(
        f"/api/v1/time-off/{request_id}/approve", headers=manager_headers
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["data"]["status"] == "APPROVED"

    # The requester should now have a mail about it.
    mail_resp = client.get("/api/v1/me/mail", headers=user_headers)
    assert mail_resp.status_code == 200
    mail = mail_resp.json()["data"]
    assert len(mail) == 1
    assert "approved" in mail[0]["subject"].lower()
    assert mail[0]["read_at"] is None


def test_refuse_requires_reason(client):
    user_headers = auth_headers(client, "payrolluser@test.com")
    manager_headers = auth_headers(client, "manager@test.com")

    type_id = client.get("/api/v1/me/time-off-types", headers=user_headers).json()["data"][0]["id"]
    start = (TODAY + timedelta(days=5)).isoformat()
    create_resp = client.post(
        "/api/v1/me/time-off",
        headers=user_headers,
        json={"time_off_type_id": type_id, "start_date": start, "end_date": start},
    )
    request_id = create_resp.json()["data"]["id"]

    resp = client.post(f"/api/v1/time-off/{request_id}/refuse", headers=manager_headers, json={})
    assert resp.status_code == 422

    resp2 = client.post(
        f"/api/v1/time-off/{request_id}/refuse",
        headers=manager_headers,
        json={"reason": "Team coverage"},
    )
    assert resp2.status_code == 200
    assert resp2.json()["data"]["status"] == "REFUSED"


def test_mark_mail_read(client):
    user_headers = auth_headers(client, "payrolluser@test.com")
    manager_headers = auth_headers(client, "manager@test.com")

    type_id = client.get("/api/v1/me/time-off-types", headers=user_headers).json()["data"][0]["id"]
    start = (TODAY + timedelta(days=5)).isoformat()
    create_resp = client.post(
        "/api/v1/me/time-off",
        headers=user_headers,
        json={"time_off_type_id": type_id, "start_date": start, "end_date": start},
    )
    request_id = create_resp.json()["data"]["id"]
    client.post(f"/api/v1/time-off/{request_id}/approve", headers=manager_headers)

    unread_resp = client.get("/api/v1/me/mail/unread-count", headers=user_headers)
    assert unread_resp.json()["data"] == 1

    mail_id = client.get("/api/v1/me/mail", headers=user_headers).json()["data"][0]["id"]
    read_resp = client.post(f"/api/v1/me/mail/{mail_id}/read", headers=user_headers)
    assert read_resp.status_code == 200
    assert read_resp.json()["data"]["read_at"] is not None

    unread_after = client.get("/api/v1/me/mail/unread-count", headers=user_headers)
    assert unread_after.json()["data"] == 0
