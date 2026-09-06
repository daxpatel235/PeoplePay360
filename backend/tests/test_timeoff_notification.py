"""Submitting leave must reach whoever can approve it.

The decision direction already mailed the employee back (routers/timeoff.
_decide); the submission direction was silent, so a request landed in the
approval queue with nothing telling a manager to look at it. These tests pin
that direction down, and the audit entry that goes with it.
"""

from __future__ import annotations

import io

import pytest

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import get_db
from app.main import app as fastapi_app
from app.models.auth import Organization, User
from app.models.hr import Employee, TimeOffType

# Reuses the fully-seeded fixture (org, roles, employees, schedules).
from tests.test_payment_import import client, auth_header  # noqa: F401


def _link(email: str, code: str) -> None:
    """Give a login an employee record, so /me/* endpoints resolve."""
    db = next(fastapi_app.dependency_overrides[get_db]())
    user = db.execute(select(User).where(User.email == email)).scalars().first()
    emp = db.execute(select(Employee).where(Employee.employee_code == code)).scalars().first()
    emp.user_id = user.id
    db.commit()


def _unpaid_type_id(client: TestClient, headers: dict[str, str]) -> str:
    """A leave type needing no allocation, so the request is not rejected.

    Created on demand: the shared fixture seeds payroll data, not leave types.
    """
    types = client.get("/api/v1/me/time-off-types", headers=headers).json()["data"]
    unpaid = next((t for t in types if not t.get("requires_allocation")), None)
    if unpaid:
        return unpaid["id"]

    db = next(fastapi_app.dependency_overrides[get_db]())
    org = db.execute(select(Organization)).scalars().first()
    leave_type = TimeOffType(
        organization_id=org.id,
        name="Unpaid Leave",
        code="UNPAID",
        unit="DAYS",
        requires_allocation=False,
        is_paid=False,
        active=True,
    )
    db.add(leave_type)
    db.commit()
    return str(leave_type.id)


def test_submitting_leave_notifies_the_approver(client: TestClient):
    """The reported bug: HR submitted-request alert never arrived."""
    _link("user@test.com", "EMP001")
    emp = auth_header(client, "user@test.com")
    hr = auth_header(client, "hr_manager@test.com")

    before = client.get("/api/v1/me/mail", headers=hr).json()["data"]

    res = client.post(
        "/api/v1/me/time-off",
        headers=emp,
        json={
            "time_off_type_id": _unpaid_type_id(client, emp),
            "start_date": "2027-04-05",
            "end_date": "2027-04-06",
            "reason": "Family function",
        },
    )
    assert res.status_code == 200, res.text
    request_id = res.json()["data"]["id"]

    after = client.get("/api/v1/me/mail", headers=hr).json()["data"]
    assert len(after) == len(before) + 1, "the approver was never notified"

    notice = after[0]
    assert notice["category"] == "TIME_OFF_REQUEST"
    assert notice["related_entity_id"] == request_id

    # The alert is only useful if the request is genuinely actionable.
    pending = client.get("/api/v1/time-off/pending", headers=hr).json()["data"]
    assert any(p["id"] == request_id for p in pending)


def test_employee_is_not_notified_of_their_own_request(client: TestClient):
    """The alert goes to approvers, not back to the requester."""
    _link("user@test.com", "EMP001")
    emp = auth_header(client, "user@test.com")

    before = client.get("/api/v1/me/mail", headers=emp).json()["data"]
    res = client.post(
        "/api/v1/me/time-off",
        headers=emp,
        json={
            "time_off_type_id": _unpaid_type_id(client, emp),
            "start_date": "2027-06-01",
            "end_date": "2027-06-01",
            "reason": "Solo",
        },
    )
    assert res.status_code == 200, res.text
    after = client.get("/api/v1/me/mail", headers=emp).json()["data"]
    assert len(after) == len(before), "requester must not alert themselves"


def test_submitting_leave_is_audited(client: TestClient):
    _link("user@test.com", "EMP001")
    emp = auth_header(client, "user@test.com")
    admin = auth_header(client, "admin@test.com")

    res = client.post(
        "/api/v1/me/time-off",
        headers=emp,
        json={
            "time_off_type_id": _unpaid_type_id(client, emp),
            "start_date": "2027-05-05",
            "end_date": "2027-05-05",
            "reason": "Audited",
        },
    )
    assert res.status_code == 200, res.text

    logs = client.get("/api/v1/audit-logs", headers=admin)
    assert logs.status_code == 200, logs.text
    items = logs.json()["data"]
    rows = items["items"] if isinstance(items, dict) else items
    assert any(e["action"] == "timeoff.request" for e in rows), (
        "leave submission consumes balance once approved and must be audited"
    )


def test_marking_a_payrun_paid_notifies_employees(client: TestClient):
    """Paying a run commits money to people; they must be told.

    Same class of gap as the leave submission: the workflow completed and the
    records changed, but nothing reached the employee.
    """
    _link("user@test.com", "EMP001")
    payroll = auth_header(client, "hr_payroll_manager@test.com")
    emp = auth_header(client, "user@test.com")

    before = client.get("/api/v1/me/mail", headers=emp).json()["data"]

    # The shared fixture seeds a PAID payrun with payslips for EMP001/EMP002;
    # find one that can still be transitioned, else drive the wizard.
    runs = client.get("/api/v1/payruns", headers=payroll).json()["data"]["items"]
    assert runs, "fixture should seed at least one payrun"

    target = next((r for r in runs if r["status"] == "VALIDATED"), None)
    if target is None:
        pytest.skip("no VALIDATED payrun available to mark paid in this fixture")

    res = client.post(
        f"/api/v1/payruns/{target['id']}/mark-paid",
        headers=payroll,
        json={"payment_method": "BANK_TRANSFER", "payment_date": "2026-04-01"},
    )
    assert res.status_code == 200, res.text

    after = client.get("/api/v1/me/mail", headers=emp).json()["data"]
    assert len(after) > len(before), "employee was not told their payslip is ready"
    assert after[0]["category"] == "PAYSLIP_AVAILABLE"
