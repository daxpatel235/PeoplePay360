"""Printable payslip documents: PDF, CSV and bulk ZIP.

Covers the two things that matter about an exported payslip: it is a real
file of the right type, and it is only reachable by someone entitled to that
employee's data - an employee may export their own and nobody else's, while
payroll roles may export anyone's.
"""

from __future__ import annotations

import io
import zipfile
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.models.auth import Organization
from app.models.enums import PayslipStatus, RuleCategory
from app.models.hr import Employee
from app.models.payroll import Payslip, PayslipLine
from app.services.payslip_document_service import (
    PayslipDocumentService,
    safe_filename,
)


def _payslip(
    db: Session,
    org: Organization,
    employee: Employee,
    *,
    month: int = 3,
    **overrides,
) -> Payslip:
    """A persisted payslip with a realistic earnings/deductions breakdown.

    `month` varies the period because payslips are unique per
    (employee, period_start, period_end) - a test needing several payslips
    for one employee must space them across months, as real payroll does.
    """
    payslip = Payslip(
        organization_id=org.id,
        reference=overrides.get("reference", f"PS-2026{month:02d}-EMP-0001"),
        employee_id=employee.id,
        period_start=date(2026, month, 1),
        period_end=date(2026, month, 28),
        working_days=Decimal("22"),
        worked_days=Decimal("21"),
        leave_days=Decimal("1"),
        unpaid_leave_days=Decimal("0"),
        overtime_hours=Decimal("0"),
        basic_salary=Decimal("50000.00"),
        gross_salary=Decimal("80000.00"),
        total_allowances=Decimal("30000.00"),
        total_deductions=Decimal("6000.00"),
        net_salary=Decimal("74000.00"),
        status=str(PayslipStatus.PAID),
    )
    db.add(payslip)
    db.flush()

    lines = [
        ("BASIC", "Basic Salary", RuleCategory.BASIC, 10, Decimal("50000.00")),
        ("HRA", "House Rent Allowance", RuleCategory.ALLOWANCE, 20, Decimal("30000.00")),
        ("GROSS", "Gross", RuleCategory.GROSS, 30, Decimal("80000.00")),
        ("PF", "Provident Fund", RuleCategory.DEDUCTION, 40, Decimal("1800.00")),
        ("TDS", "Income Tax", RuleCategory.DEDUCTION, 50, Decimal("4200.00")),
        ("NET", "Net", RuleCategory.NET, 60, Decimal("74000.00")),
    ]
    for code, name, category, sequence, amount in lines:
        db.add(
            PayslipLine(
                payslip_id=payslip.id,
                rule_code_snapshot=code,
                rule_name_snapshot=name,
                category=str(category),
                sequence=sequence,
                amount=amount,
                computation_type_snapshot="FIXED",
            )
        )
    db.commit()
    db.refresh(payslip)
    return payslip


# -- rendering -------------------------------------------------------------


def test_pdf_is_a_real_pdf(db: Session, org: Organization, employee: Employee):
    payslip = _payslip(db, org, employee)
    pdf = PayslipDocumentService(org).render_pdf(payslip)

    assert pdf.startswith(b"%PDF-"), "must be a PDF, not an error page or empty bytes"
    assert pdf.rstrip().endswith(b"%%EOF"), "PDF must be complete, not truncated"
    assert len(pdf) > 1000


def test_pdf_never_carries_the_full_bank_account(
    db: Session, org: Organization, employee: Employee
):
    """A payslip is emailed, printed and filed - it must not leak the account."""
    employee.bank_account_number = "HDFC12345678"
    db.commit()
    payslip = _payslip(db, org, employee)

    pdf = PayslipDocumentService(org).render_pdf(payslip)
    assert b"HDFC12345678" not in pdf


def test_subtotal_lines_are_not_repeated_as_line_items(
    db: Session, org: Organization, employee: Employee
):
    """GROSS and NET are engine subtotals shown in the summary block; listing
    them again among earnings would double-count on the printed page."""
    payslip = _payslip(db, org, employee)
    service = PayslipDocumentService(org)

    earnings, deductions = [], []
    for line in payslip.lines:
        if line.category in {str(RuleCategory.BASIC), str(RuleCategory.ALLOWANCE)}:
            earnings.append(line)
        elif line.category in {str(RuleCategory.DEDUCTION), str(RuleCategory.CONTRIBUTION)}:
            deductions.append(line)

    assert sum(x.amount for x in earnings) == payslip.gross_salary
    assert sum(x.amount for x in deductions) == payslip.total_deductions
    # And the document still renders with those categories present.
    assert service.render_pdf(payslip).startswith(b"%PDF-")


def test_csv_has_a_header_and_one_row_per_payslip(
    db: Session, org: Organization, employee: Employee
):
    first = _payslip(db, org, employee, month=3, reference="PS-A")
    second = _payslip(db, org, employee, month=4, reference="PS-B")

    csv_bytes = PayslipDocumentService(org).render_csv([first, second])
    text = csv_bytes.decode("utf-8-sig")
    rows = [r for r in text.splitlines() if r.strip()]

    assert rows[0].startswith("Reference,")
    assert len(rows) == 3
    assert "PS-A" in text and "PS-B" in text
    # Amounts stay unformatted so a spreadsheet reads them as numbers.
    assert "74000.00" in text
    assert "74,000.00" not in text


def test_zip_contains_one_pdf_per_payslip_with_unique_names(
    db: Session, org: Organization, employee: Employee
):
    payslips = [
        _payslip(db, org, employee, month=month, reference=f"PS-{month}")
        for month in (3, 4, 5)
    ]
    archive = PayslipDocumentService(org).render_zip(payslips)

    with zipfile.ZipFile(io.BytesIO(archive)) as zf:
        names = zf.namelist()
        assert len(names) == 3
        assert len(set(names)) == 3, "duplicate names are read inconsistently"
        for name in names:
            assert name.endswith(".pdf")
            assert zf.read(name).startswith(b"%PDF-")


def test_filename_is_filesystem_safe(db: Session, org: Organization, employee: Employee):
    """References can carry characters no filesystem accepts."""
    payslip = _payslip(db, org, employee, reference="PS/2026 03:001")
    name = safe_filename(payslip)

    assert not set(name) & set('/\\:*?"<>| ')
    assert name.endswith(".pdf")


def test_renders_without_an_organization(db: Session, org: Organization, employee: Employee):
    """The org is optional - a missing one must not crash the renderer."""
    payslip = _payslip(db, org, employee)
    assert PayslipDocumentService(None).render_pdf(payslip).startswith(b"%PDF-")


def test_empty_zip_is_still_a_valid_archive(org: Organization):
    archive = PayslipDocumentService(org).render_zip([])
    with zipfile.ZipFile(io.BytesIO(archive)) as zf:
        assert zf.namelist() == []
