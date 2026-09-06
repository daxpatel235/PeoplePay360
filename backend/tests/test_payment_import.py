"""Integration and unit tests for Payment CSV Import and Template download."""

from __future__ import annotations

import io
from datetime import date, time
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.permissions import ALL_PERMISSIONS, PERMISSION_DESCRIPTIONS, ROLE_PERMISSIONS
from app.core.security import hash_password
import app.models  # noqa: F401
from app.main import app as fastapi_app
from app.models.auth import Organization, Permission, Role, User
from app.models.enums import (
    ComputationType,
    ContractStatus,
    EmployeeStatus,
    EmployeeType,
    PaymentMethod,
    PaymentStatus,
    PayrunStatus,
    PayslipStatus,
    RoleName,
    RuleCategory,
    ScheduleType,
    WageType,
)
from app.models.hr import Contract, Employee, WorkingSchedule, WorkingScheduleDay
from app.models.payroll import Payment, Payrun, Payslip, SalaryRule, SalaryStructure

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
    org = Organization(name="Test Org", slug="test-org", is_active=True)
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
    schedule.weekly_hours = Decimal("40")
    db.add(schedule)
    db.flush()

    structure = SalaryStructure(
        organization_id=org.id, name="Regular", code="REGULAR", currency="INR", active=True
    )
    rule = SalaryRule(
        name="Basic Salary",
        code="BASIC",
        category=str(RuleCategory.BASIC),
        sequence=10,
        computation_type=str(ComputationType.FIXED),
        amount=Decimal("50000.00"),
        contributes_to_gross=True,
        contributes_to_net=True,
        taxable=True,
    )
    structure.rules.append(rule)
    db.add(structure)
    db.flush()

    emp1 = Employee(
        organization_id=org.id,
        employee_code="EMP001",
        first_name="Anita",
        last_name="Desai",
        email="anita@test.com",
        employee_type=str(EmployeeType.FULL_TIME),
        status=str(EmployeeStatus.ACTIVE),
        hire_date=date(2025, 1, 1),
        department="Engineering",
        job_position="Developer",
        working_schedule_id=schedule.id,
        bank_account_number="123456789012",
        bank_identifier="HDFC0001234",
    )
    emp2 = Employee(
        organization_id=org.id,
        employee_code="EMP002",
        first_name="Rohan",
        last_name="Verma",
        email="rohan@test.com",
        employee_type=str(EmployeeType.FULL_TIME),
        status=str(EmployeeStatus.ACTIVE),
        hire_date=date(2025, 1, 1),
        department="Design",
        job_position="Designer",
        working_schedule_id=schedule.id,
        bank_account_number="987654321098",
        bank_identifier="ICIC0005678",
    )
    db.add_all([emp1, emp2])
    db.flush()

    c1 = Contract(
        organization_id=org.id,
        employee_id=emp1.id,
        contract_number="CTR-001",
        wage_type=str(WageType.MONTHLY),
        wage=Decimal("50000.00"),
        employment_type=str(EmployeeType.FULL_TIME),
        start_date=date(2025, 1, 1),
        status=str(ContractStatus.ACTIVE),
        salary_structure_id=structure.id,
    )
    c2 = Contract(
        organization_id=org.id,
        employee_id=emp2.id,
        contract_number="CTR-002",
        wage_type=str(WageType.MONTHLY),
        wage=Decimal("60000.00"),
        employment_type=str(EmployeeType.FULL_TIME),
        start_date=date(2025, 1, 1),
        status=str(ContractStatus.ACTIVE),
        salary_structure_id=structure.id,
    )
    db.add_all([c1, c2])
    db.flush()

    # Create a payrun with payslips and payments
    payrun = Payrun(
        organization_id=org.id,
        name="March 2026",
        reference="PR-2026-03",
        salary_structure_id=structure.id,
        period_start=date(2026, 3, 1),
        period_end=date(2026, 3, 31),
        status=PayrunStatus.PAID,
        employee_count=2,
        total_gross=Decimal("110000.00"),
        total_net=Decimal("110000.00"),
    )
    db.add(payrun)
    db.flush()

    slip1 = Payslip(
        organization_id=org.id,
        reference="SLIP-2026-03-0001",
        employee_id=emp1.id,
        payrun_id=payrun.id,
        contract_id=c1.id,
        salary_structure_id=structure.id,
        period_start=date(2026, 3, 1),
        period_end=date(2026, 3, 31),
        basic_salary=Decimal("50000.00"),
        gross_salary=Decimal("50000.00"),
        net_salary=Decimal("50000.00"),
        status=PayslipStatus.VALIDATED,
    )
    slip2 = Payslip(
        organization_id=org.id,
        reference="SLIP-2026-03-0002",
        employee_id=emp2.id,
        payrun_id=payrun.id,
        contract_id=c2.id,
        salary_structure_id=structure.id,
        period_start=date(2026, 3, 1),
        period_end=date(2026, 3, 31),
        basic_salary=Decimal("60000.00"),
        gross_salary=Decimal("60000.00"),
        net_salary=Decimal("60000.00"),
        status=PayslipStatus.VALIDATED,
    )
    db.add_all([slip1, slip2])
    db.flush()

    # Pre-populate one in-flight payment for emp1
    payment1 = Payment(
        payslip_id=slip1.id,
        employee_id=emp1.id,
        amount=Decimal("50000.00"),
        payment_date=date(2026, 3, 31),
        payment_method=PaymentMethod.BANK_TRANSFER,
        status=PaymentStatus.PROCESSING,
        notes="Awaiting settlement",
    )
    db.add(payment1)
    db.commit()
    db.close()

    with TestClient(fastapi_app) as tc:
        yield tc

    fastapi_app.dependency_overrides.clear()


def auth_header(client: TestClient, role_email: str) -> dict[str, str]:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": role_email, "password": PASSWORD},
    )
    assert res.status_code == 200, res.text
    token = res.json()["data"]["token"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_download_payment_csv_template(client: TestClient):
    headers = auth_header(client, "hr_payroll_manager@test.com")
    res = client.get("/api/v1/payments/template.csv", headers=headers)
    assert res.status_code == 200
    assert "text/csv" in res.headers["content-type"]
    assert "payment-import-template.csv" in res.headers.get("content-disposition", "")
    content = res.text
    assert "employee_code" in content
    assert "payslip_reference" in content
    assert "transaction_reference" in content


def test_import_payment_csv_settlement(client: TestClient):
    headers = auth_header(client, "hr_payroll_manager@test.com")

    # CSV to settle emp1 payment and create/settle emp2 payment
    csv_data = (
        "employee_code,payslip_reference,amount,payment_date,payment_method,transaction_reference,status,notes\n"
        "EMP001,,50000.00,2026-04-01,BANK_TRANSFER,UTR-HDFC-998811,PAID,HDFC NEFT settled\n"
        ",SLIP-2026-03-0002,60000.00,2026-04-01,BANK_TRANSFER,UTR-ICICI-445566,PAID,ICICI settled\n"
    )
    files = {"file": ("settlement.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")}

    res = client.post("/api/v1/payments/import-csv", headers=headers, files=files)
    assert res.status_code == 200, res.text
    body = res.json()["data"]
    assert body["total_rows"] == 2
    assert body["successful_count"] == 2
    assert body["failed_count"] == 0
    assert body["created_count"] == 1  # slip2 had no prior payment record
    assert body["updated_count"] == 1  # emp1 already had a payment record

    # Verify payments list now shows both as PAID
    list_res = client.get("/api/v1/payments", headers=headers)
    assert list_res.status_code == 200
    payments = list_res.json()["data"]["items"]
    assert len(payments) == 2
    for p in payments:
        assert p["status"] == "PAID"
        assert p["transaction_reference"] in ["UTR-HDFC-998811", "UTR-ICICI-445566"]


def test_import_payment_csv_dry_run(client: TestClient):
    headers = auth_header(client, "hr_payroll_manager@test.com")

    csv_data = (
        "employee_code,amount,payment_date,payment_method,transaction_reference,status,notes\n"
        "EMP001,50000.00,2026-04-01,BANK_TRANSFER,UTR-DRYRUN-01,PAID,Testing dry run\n"
    )
    files = {"file": ("test.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")}

    res = client.post("/api/v1/payments/import-csv?dry_run=true", headers=headers, files=files)
    assert res.status_code == 200
    body = res.json()["data"]
    assert body["successful_count"] == 1
    assert "preview" in res.json()["message"].lower()

    # Verify database was NOT changed
    list_res = client.get("/api/v1/payments", headers=headers)
    payments = list_res.json()["data"]["items"]
    emp1_pay = next(p for p in payments if p["employee_id"])
    assert emp1_pay["status"] == "PROCESSING"  # Still unchanged


def test_import_payment_csv_validation_errors(client: TestClient):
    headers = auth_header(client, "hr_payroll_manager@test.com")

    csv_data = (
        "employee_code,amount,payment_date,status\n"
        "NONEXISTENT,50000.00,2026-04-01,PAID\n"
        "EMP001,-100.00,2026-04-01,PAID\n"
        "EMP001,50000.00,invalid-date,PAID\n"
        "EMP001,50000.00,2026-04-01,INVALID_STATUS\n"
        ",50000.00,2026-04-01,PAID\n"  # missing identifier
    )
    files = {"file": ("bad.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")}

    res = client.post("/api/v1/payments/import-csv", headers=headers, files=files)
    assert res.status_code == 200
    body = res.json()["data"]
    assert body["successful_count"] == 0
    assert body["failed_count"] == 5
    assert len(body["errors"]) == 5
    err_msgs = [e["message"] for e in body["errors"]]
    assert any("NONEXISTENT" in m for m in err_msgs)
    assert any("negative" in m.lower() for m in err_msgs)
    assert any("date format" in m.lower() for m in err_msgs)
    assert any("invalid status" in m.lower() for m in err_msgs)
    assert any("missing identifier" in m.lower() for m in err_msgs)


def test_rbac_payment_import(client: TestClient):
    # HR Manager owns people, not money: must be forbidden (403)
    hr_headers = auth_header(client, "hr_manager@test.com")
    csv_data = "employee_code,status\nEMP001,PAID\n"
    files = {"file": ("test.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")}

    res = client.post("/api/v1/payments/import-csv", headers=hr_headers, files=files)
    assert res.status_code == 403

    # Admin owns everything: must succeed (200)
    admin_headers = auth_header(client, "admin@test.com")
    files = {"file": ("test.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")}
    res_admin = client.post("/api/v1/payments/import-csv", headers=admin_headers, files=files)
    assert res_admin.status_code == 200


def test_dry_run_creating_new_payment_does_not_crash(client: TestClient):
    """Regression: a dry run whose rows CREATE payments used to 500.

    rollback() expires the session, so a Payment that was never flushed came
    back with id=None and PaymentRead.model_validate raised. slip2 has no
    prior payment record, so this row takes the create path.
    """
    headers = auth_header(client, "hr_payroll_manager@test.com")
    csv_data = (
        "payslip_reference,amount,payment_date,status,transaction_reference\n"
        "SLIP-2026-03-0002,60000.00,2026-04-01,PAID,UTR-DRYRUN-NEW\n"
    )
    files = {"file": ("new.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")}

    res = client.post("/api/v1/payments/import-csv?dry_run=true", headers=headers, files=files)
    assert res.status_code == 200, res.text
    body = res.json()["data"]
    assert body["created_count"] == 1
    assert body["failed_count"] == 0
    # The preview echoes the would-be payment, with a real id.
    assert len(body["payments"]) == 1
    assert body["payments"][0]["id"]
    assert body["payments"][0]["transaction_reference"] == "UTR-DRYRUN-NEW"

    # Nothing was actually persisted: slip2 still has no payment.
    listed = client.get("/api/v1/payments", headers=headers).json()["data"]["items"]
    assert len(listed) == 1
    assert listed[0]["transaction_reference"] != "UTR-DRYRUN-NEW"


def test_blank_trailing_rows_are_not_counted(client: TestClient):
    """Spreadsheet exports end with blank lines; they must not inflate totals."""
    headers = auth_header(client, "hr_payroll_manager@test.com")
    csv_data = (
        "employee_code,amount,payment_date,status\n"
        "EMP001,50000.00,2026-04-01,PAID\n"
        ",,,\n"
        ",,,\n"
    )
    files = {"file": ("trailing.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")}

    res = client.post("/api/v1/payments/import-csv", headers=headers, files=files)
    assert res.status_code == 200
    body = res.json()["data"]
    assert body["total_rows"] == 1
    assert body["successful_count"] == 1
    assert body["failed_count"] == 0


def test_error_rows_report_their_real_file_line(client: TestClient):
    """A blank row must not shift the line number reported for later errors."""
    headers = auth_header(client, "hr_payroll_manager@test.com")
    csv_data = (
        "employee_code,amount,payment_date,status\n"
        ",,,\n"
        "NONEXISTENT,50000.00,2026-04-01,PAID\n"
    )
    files = {"file": ("gap.csv", io.BytesIO(csv_data.encode("utf-8")), "text/csv")}

    res = client.post("/api/v1/payments/import-csv", headers=headers, files=files)
    body = res.json()["data"]
    assert body["total_rows"] == 1
    assert body["failed_count"] == 1
    # Row 2 of the data section = the third line of the file, counting the header.
    assert body["errors"][0]["row"] == 2
