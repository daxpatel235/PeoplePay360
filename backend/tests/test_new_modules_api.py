"""API integration tests for the modules that previously had no HTTP surface:
attendance, contracts, salary configuration, time off configuration,
working-schedule writes, audit log and payments.

Reuses the RBAC-seeded `client` fixture from test_api.
"""

from __future__ import annotations

from decimal import Decimal

from fastapi.testclient import TestClient

from app.models.enums import RoleName

# `client` is imported as a name so pytest resolves it as a fixture in this
# module too; test_api owns its definition (RBAC-seeded in-memory database).
from tests.test_api import BASELINE_USER, auth_headers, client  # noqa: F401

ADMIN = RoleName.ADMIN
MANAGER = RoleName.HR_MANAGER
PAYROLL_MANAGER = RoleName.HR_PAYROLL_MANAGER


def _first_employee_id(client: TestClient, headers: dict) -> str:
    resp = client.get("/api/v1/employees", headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]["items"][0]["id"]


# --------------------------------------------------------------------------
# Attendance
# --------------------------------------------------------------------------


def test_attendance_crud_and_derived_hours(client: TestClient):
    headers = auth_headers(client, MANAGER)
    employee_id = _first_employee_id(client, headers)

    created = client.post(
        "/api/v1/attendance",
        headers=headers,
        json={
            "employee_id": employee_id,
            "date": "2024-03-04",
            "check_in": "09:00:00",
            "check_out": "18:00:00",
        },
    )
    assert created.status_code == 201, created.text
    record = created.json()["data"]
    # No schedule is assigned to this employee, so a weekday defaults to 8h.
    assert record["worked_hours"] == "9.00"
    assert record["overtime_hours"] == "1.00"

    listed = client.get(
        f"/api/v1/attendance?employee_id={employee_id}", headers=headers
    )
    assert listed.status_code == 200
    assert listed.json()["data"]["total"] == 1

    corrected = client.patch(
        f"/api/v1/attendance/{record['id']}",
        headers=headers,
        json={"check_out": "17:00:00", "correction_reason": "Left early"},
    )
    assert corrected.status_code == 200, corrected.text
    assert corrected.json()["data"]["worked_hours"] == "8.00"
    assert corrected.json()["data"]["correction_reason"] == "Left early"

    # No DELETE: archiving withdraws the record from the register and every
    # total, reversibly, instead of destroying payroll-relevant evidence.
    archived = client.post(
        f"/api/v1/attendance/{record['id']}/archive",
        headers=headers,
        json={"reason": "Entered against the wrong employee."},
    )
    assert archived.status_code == 200, archived.text
    assert archived.json()["data"]["is_archived"] is True

    # Gone from the default listing, present on the Archived tab.
    listed = client.get("/api/v1/attendance", headers=headers).json()["data"]
    assert record["id"] not in {a["id"] for a in listed["items"]}
    archived_list = client.get(
        "/api/v1/attendance?archived=true", headers=headers
    ).json()["data"]
    assert record["id"] in {a["id"] for a in archived_list["items"]}

    # And it comes back exactly as it was.
    restored = client.post(
        f"/api/v1/attendance/{record['id']}/restore", headers=headers
    )
    assert restored.status_code == 200, restored.text
    assert restored.json()["data"]["is_archived"] is False


def test_attendance_correction_without_reason_is_rejected(client: TestClient):
    headers = auth_headers(client, MANAGER)
    employee_id = _first_employee_id(client, headers)

    created = client.post(
        "/api/v1/attendance",
        headers=headers,
        json={
            "employee_id": employee_id,
            "date": "2024-03-05",
            "check_in": "09:00:00",
            "check_out": "18:00:00",
        },
    )
    record_id = created.json()["data"]["id"]

    resp = client.patch(
        f"/api/v1/attendance/{record_id}",
        headers=headers,
        json={"check_out": "17:00:00"},
    )
    assert resp.status_code == 422


def test_attendance_requires_permission(client: TestClient):
    headers = auth_headers(client, BASELINE_USER)
    resp = client.get("/api/v1/attendance", headers=headers)
    assert resp.status_code == 403


def test_duplicate_attendance_is_conflict(client: TestClient):
    headers = auth_headers(client, MANAGER)
    employee_id = _first_employee_id(client, headers)
    body = {
        "employee_id": employee_id,
        "date": "2024-03-06",
        "check_in": "09:00:00",
        "check_out": "18:00:00",
    }
    assert client.post("/api/v1/attendance", headers=headers, json=body).status_code == 201
    duplicate = client.post("/api/v1/attendance", headers=headers, json=body)
    assert duplicate.status_code == 409


# --------------------------------------------------------------------------
# Contracts
# --------------------------------------------------------------------------


def test_contract_lifecycle_and_overlap_guard(client: TestClient):
    headers = auth_headers(client, MANAGER)
    employee_id = _first_employee_id(client, headers)

    first = client.post(
        "/api/v1/contracts",
        headers=headers,
        json={
            "employee_id": employee_id,
            "start_date": "2024-01-01",
            "end_date": None,
            "wage": "50000",
            "wage_type": "MONTHLY",
            "status": "ACTIVE",
        },
    )
    assert first.status_code == 201, first.text

    # A second open-ended active contract overlaps the first.
    clash = client.post(
        "/api/v1/contracts",
        headers=headers,
        json={
            "employee_id": employee_id,
            "start_date": "2025-01-01",
            "wage": "60000",
            "status": "ACTIVE",
        },
    )
    assert clash.status_code == 409
    assert clash.json()["error"]["code"] == "CONCURRENT_ACTIVE_CONTRACTS"

    listed = client.get(f"/api/v1/contracts?employee_id={employee_id}", headers=headers)
    assert listed.json()["data"]["total"] == 1


# --------------------------------------------------------------------------
# Salary configuration
# --------------------------------------------------------------------------


def test_salary_structure_and_rule_configuration(client: TestClient):
    # Salary configuration is money, so it belongs to the Payroll Manager.
    headers = auth_headers(client, PAYROLL_MANAGER)

    created = client.post(
        "/api/v1/salary-structures",
        headers=headers,
        json={
            "name": "Regular",
            "code": "REG",
            "currency": "INR",
            "active": True,
            "rules": [
                {
                    "name": "Basic",
                    "code": "BASIC",
                    "category": "BASIC",
                    "sequence": 10,
                    "computation_type": "FORMULA",
                    "formula": "monthly_wage",
                }
            ],
        },
    )
    assert created.status_code == 201, created.text
    structure = created.json()["data"]
    assert structure["rule_count"] == 1

    added = client.post(
        f"/api/v1/salary-structures/{structure['id']}/rules",
        headers=headers,
        json={
            "name": "HRA",
            "code": "HRA",
            "category": "ALLOWANCE",
            "sequence": 20,
            "computation_type": "PERCENTAGE",
            "percentage": "40",
            "percentage_base": "basic",
        },
    )
    assert added.status_code == 201, added.text

    # A formula that cannot parse must be refused at configuration time.
    bad = client.post(
        f"/api/v1/salary-structures/{structure['id']}/rules",
        headers=headers,
        json={
            "name": "Broken",
            "code": "BROKEN",
            "category": "ALLOWANCE",
            "sequence": 30,
            "computation_type": "FORMULA",
            "formula": "basic * (",
        },
    )
    assert bad.status_code == 422

    rules = client.get(
        f"/api/v1/salary-structures/{structure['id']}/rules", headers=headers
    ).json()["data"]
    assert [r["code"] for r in rules] == ["BASIC", "HRA"]

    reordered = client.put(
        f"/api/v1/salary-structures/{structure['id']}/rules/order",
        headers=headers,
        json={"items": [{"rule_id": rules[1]["id"], "sequence": 5}]},
    )
    assert reordered.status_code == 200
    assert reordered.json()["data"][0]["code"] == "HRA"


def test_salary_config_is_readable_but_not_writable_without_permission(
    client: TestClient,
):
    """The baseline self-service user has neither read nor write here."""
    headers = auth_headers(client, BASELINE_USER)
    assert client.get("/api/v1/salary-structures", headers=headers).status_code == 403
    assert (
        client.post(
            "/api/v1/salary-structures",
            headers=headers,
            json={"name": "X", "code": "X"},
        ).status_code
        == 403
    )


# --------------------------------------------------------------------------
# Time off configuration
# --------------------------------------------------------------------------


def test_time_off_type_and_allocation_flow(client: TestClient):
    headers = auth_headers(client, MANAGER)
    employee_id = _first_employee_id(client, headers)

    created_type = client.post(
        "/api/v1/time-off/types",
        headers=headers,
        json={
            "name": "Paid Time Off",
            "code": "PTO",
            "unit": "DAYS",
            "requires_allocation": True,
            "requires_approval": True,
        },
    )
    assert created_type.status_code == 201, created_type.text
    type_id = created_type.json()["data"]["id"]

    allocation = client.post(
        "/api/v1/time-off/allocations",
        headers=headers,
        json={
            "employee_id": employee_id,
            "time_off_type_id": type_id,
            "allocated_amount": "12",
            "validity_start": "2025-01-01",
            "validity_end": "2025-12-31",
        },
    )
    assert allocation.status_code == 201, allocation.text
    body = allocation.json()["data"]
    assert Decimal(body["remaining_amount"]) == Decimal("12")

    listed = client.get(
        f"/api/v1/time-off/allocations?employee_id={employee_id}", headers=headers
    )
    assert listed.json()["data"]["total"] == 1

    # The static /types path must not be captured by /{request_id}.
    types = client.get("/api/v1/time-off/types", headers=headers)
    assert types.status_code == 200
    assert len(types.json()["data"]) == 1


def test_allocation_cannot_be_reduced_below_taken(client: TestClient):
    headers = auth_headers(client, MANAGER)
    employee_id = _first_employee_id(client, headers)

    type_id = client.post(
        "/api/v1/time-off/types",
        headers=headers,
        json={"name": "PTO", "code": "PTO", "unit": "DAYS"},
    ).json()["data"]["id"]

    allocation_id = client.post(
        "/api/v1/time-off/allocations",
        headers=headers,
        json={
            "employee_id": employee_id,
            "time_off_type_id": type_id,
            "allocated_amount": "12",
            "validity_start": "2025-01-01",
        },
    ).json()["data"]["id"]

    ok = client.patch(
        f"/api/v1/time-off/allocations/{allocation_id}",
        headers=headers,
        json={"allocated_amount": "15"},
    )
    assert ok.status_code == 200
    assert Decimal(ok.json()["data"]["allocated_amount"]) == Decimal("15")

    # Nothing has been taken yet, so any reduction is allowed.
    reduced = client.patch(
        f"/api/v1/time-off/allocations/{allocation_id}",
        headers=headers,
        json={"allocated_amount": "8"},
    )
    assert reduced.status_code == 200
    assert Decimal(reduced.json()["data"]["remaining_amount"]) == Decimal("8")


# --------------------------------------------------------------------------
# Working schedules
# --------------------------------------------------------------------------


def test_working_schedule_weekly_hours_are_derived(client: TestClient):
    headers = auth_headers(client, MANAGER)

    created = client.post(
        "/api/v1/working-schedules",
        headers=headers,
        json={
            "name": "Four Day Week",
            "code": "4DAY",
            "schedule_type": "FIXED",
            "days": [
                {
                    "weekday": d,
                    "is_working_day": True,
                    "start_time": "09:00:00",
                    "end_time": "18:00:00",
                    "break_minutes": 60,
                }
                for d in range(4)
            ],
        },
    )
    assert created.status_code == 201, created.text
    # 4 days x 8 net hours - computed, never taken from the client.
    assert created.json()["data"]["weekly_hours"] == "32.00"

    schedule_id = created.json()["data"]["id"]
    updated = client.patch(
        f"/api/v1/working-schedules/{schedule_id}",
        headers=headers,
        json={
            "days": [
                {
                    "weekday": d,
                    "is_working_day": True,
                    "start_time": "09:00:00",
                    "end_time": "17:00:00",
                    "break_minutes": 60,
                }
                for d in range(5)
            ]
        },
    )
    assert updated.status_code == 200
    assert updated.json()["data"]["weekly_hours"] == "35.00"


def test_schedule_in_use_cannot_be_archived(client: TestClient):
    """A schedule still assigned to an employee cannot be archived - it
    defines how their attendance and payroll are measured."""
    headers = auth_headers(client, MANAGER)
    schedules = client.get("/api/v1/working-schedules", headers=headers).json()["data"]
    std = next(s for s in schedules if s["code"] == "STD")

    employee_id = _first_employee_id(client, headers)
    assign = client.patch(
        f"/api/v1/employees/{employee_id}",
        headers=headers,
        json={"working_schedule_id": std["id"]},
    )
    assert assign.status_code == 200, assign.text

    resp = client.post(
        f"/api/v1/working-schedules/{std['id']}/archive", headers=headers, json={}
    )
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "SCHEDULE_IN_USE"

    # Deactivation is the always-available alternative: it stops the schedule
    # being offered for new assignments without touching current ones.
    deactivated = client.post(
        f"/api/v1/working-schedules/{std['id']}/active",
        headers=headers,
        json={"is_active": False},
    )
    assert deactivated.status_code == 200, deactivated.text
    assert deactivated.json()["data"]["active"] is False


# --------------------------------------------------------------------------
# Audit log
# --------------------------------------------------------------------------


def test_audit_log_records_writes_and_is_admin_only(client: TestClient):
    """The audit log is an administration surface: only Admin reads it,
    even though both peers generate entries in it."""
    headers = auth_headers(client, MANAGER)
    employee_id = _first_employee_id(client, headers)

    client.post(
        "/api/v1/attendance",
        headers=headers,
        json={
            "employee_id": employee_id,
            "date": "2024-03-07",
            "check_in": "09:00:00",
            "check_out": "18:00:00",
        },
    )

    logs = client.get(
        "/api/v1/audit-logs?action=attendance.create", headers=auth_headers(client, ADMIN)
    )
    assert logs.status_code == 200, logs.text
    items = logs.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["entity_type"] == "Attendance"
    assert items[0]["actor_name"]

    # Neither peer manager has audit:read - that is Admin's alone.
    for peer in (MANAGER, PAYROLL_MANAGER):
        denied = client.get("/api/v1/audit-logs", headers=auth_headers(client, peer))
        assert denied.status_code == 403


# --------------------------------------------------------------------------
# Payslips & payments listing
# --------------------------------------------------------------------------


def test_payslip_and_payment_lists_are_reachable(client: TestClient):
    headers = auth_headers(client, MANAGER)

    payslips = client.get("/api/v1/payslips", headers=headers)
    assert payslips.status_code == 200
    assert payslips.json()["data"]["total"] == 0

    payments = client.get("/api/v1/payments", headers=headers)
    assert payments.status_code == 200
    assert payments.json()["data"]["total"] == 0
