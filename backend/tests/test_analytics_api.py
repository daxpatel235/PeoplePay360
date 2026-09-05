"""Analytics endpoints: shape, permission gating and period validation."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.models.enums import RoleName
from tests.test_api import BASELINE_USER, auth_headers, client  # noqa: F401


@pytest.mark.parametrize(
    "role,expected",
    [
        (RoleName.HR_MANAGER, 200),
        (RoleName.HR_PAYROLL_MANAGER, 200),
        # Purely self-service: no org-wide analytics.
        (RoleName.HR_PAYROLL_USER, 403),
        (BASELINE_USER, 403),
    ],
)
def test_dashboard_permission_gating(client, role, expected):  # noqa: F811
    resp = client.get("/api/v1/analytics/dashboard", headers=auth_headers(client, role))
    assert resp.status_code == expected, resp.text


@pytest.mark.parametrize(
    "role,expected",
    [
        (RoleName.HR_MANAGER, 200),
        (RoleName.HR_PAYROLL_MANAGER, 200),
        (RoleName.HR_PAYROLL_USER, 403),
        (BASELINE_USER, 403),
    ],
)
def test_reports_permission_gating(client, role, expected):  # noqa: F811
    resp = client.get("/api/v1/analytics/reports", headers=auth_headers(client, role))
    assert resp.status_code == expected, resp.text


def test_dashboard_reports_seeded_headcount(client):  # noqa: F811
    resp = client.get(
        "/api/v1/analytics/dashboard", headers=auth_headers(client, RoleName.HR_MANAGER)
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]

    # Three employees are seeded, all active; none has attendance or leave.
    assert data["total_employees"] == 3
    assert data["active_employees"] == 3
    assert data["present_today"] == 0
    assert data["on_leave_today"] == 0
    assert data["pending_time_off"] == 0
    # No payrun has been processed, so there is nothing to chart.
    assert data["latest_payrun"] is None
    assert data["trend"] == []


def test_reports_defaults_to_year_to_date(client):  # noqa: F811
    resp = client.get(
        "/api/v1/analytics/reports", headers=auth_headers(client, RoleName.HR_MANAGER)
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]

    assert data["period_start"].endswith("-01-01")
    assert data["headcount"] == 3
    assert data["payslip_count"] == 0
    # Both seeded departments appear even with no payroll in the window.
    departments = {d["department"]: d for d in data["by_department"]}
    assert departments["Engineering"]["headcount"] == 2
    assert departments["Sales"]["headcount"] == 1
    assert departments["Sales"]["gross"] == "0"


def test_reports_rejects_inverted_period(client):  # noqa: F811
    resp = client.get(
        "/api/v1/analytics/reports",
        params={"period_start": "2025-12-31", "period_end": "2025-01-01"},
        headers=auth_headers(client, RoleName.HR_MANAGER),
    )
    assert resp.status_code == 422, resp.text
    assert "period_end" in resp.json()["error"]["message"]


def test_analytics_requires_authentication(client):  # noqa: F811
    assert client.get("/api/v1/analytics/dashboard").status_code == 401
    assert client.get("/api/v1/analytics/reports").status_code == 401
