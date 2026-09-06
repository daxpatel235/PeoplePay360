"""Printable payslip documents: PDF, CSV and bulk ZIP.

Renders a persisted Payslip into a self-contained A4 PDF using reportlab.
Nothing here recomputes pay: every figure is read from the stored payslip
and its snapshotted lines, so a document reprinted years later shows exactly
what the engine produced at the time - the same guarantee the payslip's own
rule snapshots provide.

The layout is deliberately plain and monochrome so it survives an office
laser printer and a photocopy: this is a statutory-style document, not a
marketing page.
"""

from __future__ import annotations

import csv
import io
import re
import uuid
import zipfile
from collections.abc import Iterable
from datetime import date
from decimal import Decimal

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.models.auth import Organization
from app.models.enums import RuleCategory
from app.models.payroll import Payslip

# House colours, kept close to the app's own palette so a printed payslip
# reads as the same product as the screen it came from.
_INK = colors.HexColor("#1F2933")
_MUTED = colors.HexColor("#6B7280")
_RULE = colors.HexColor("#D1D5DB")
_BAND = colors.HexColor("#F3F4F6")
_BRAND = colors.HexColor("#714B67")

# Earnings add to gross; the rest reduce it. GROSS/NET are engine subtotals
# and are shown in the summary block instead of as line items, so they never
# appear twice.
_EARNING_CATEGORIES = {RuleCategory.BASIC, RuleCategory.ALLOWANCE}
_DEDUCTION_CATEGORIES = {RuleCategory.DEDUCTION, RuleCategory.CONTRIBUTION}
_SUBTOTAL_CATEGORIES = {RuleCategory.GROSS, RuleCategory.NET}


def _money(value: Decimal | None) -> str:
    """Group in the Indian convention (1,23,456.78) - this product's market."""
    if value is None:
        return "-"
    quantised = Decimal(value).quantize(Decimal("0.01"))
    sign = "-" if quantised < 0 else ""
    whole, _, frac = f"{abs(quantised):.2f}".partition(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        head = re.sub(r"(\d)(?=(\d\d)+$)", r"\1,", head)
        whole = f"{head},{tail}"
    return f"{sign}{whole}.{frac}"


def _days(value: Decimal | None) -> str:
    """Trim trailing zeros: 21.00 -> 21, 20.50 -> 20.5."""
    if value is None:
        return "-"
    text = f"{Decimal(value):.2f}".rstrip("0").rstrip(".")
    return text or "0"


def _fmt_date(value: date | None) -> str:
    return value.strftime("%d %b %Y") if value else "-"


def safe_filename(payslip: Payslip) -> str:
    """A filename that survives every OS: no slashes, spaces or colons."""
    employee = payslip.employee
    code = employee.employee_code if employee else "employee"
    stem = f"payslip-{code}-{payslip.period_start:%Y-%m}-{payslip.reference}"
    return re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip("-") + ".pdf"


class PayslipDocumentService:
    """Renders stored payslips as printable documents."""

    def __init__(self, organization: Organization | None = None) -> None:
        self.organization = organization

    # -- PDF ---------------------------------------------------------------

    def render_pdf(self, payslip: Payslip) -> bytes:
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(
            buffer,
            pagesize=A4,
            leftMargin=16 * mm,
            rightMargin=16 * mm,
            topMargin=14 * mm,
            bottomMargin=16 * mm,
            title=f"Payslip {payslip.reference}",
            author=self._org_name(),
            subject=f"Payslip for {self._period_label(payslip)}",
        )
        doc.build(
            self._story(payslip),
            onFirstPage=self._paint_footer,
            onLaterPages=self._paint_footer,
        )
        return buffer.getvalue()

    def render_zip(self, payslips: Iterable[Payslip]) -> bytes:
        """Every payslip as one ZIP, for a whole payrun.

        Filenames are de-duplicated defensively: two payslips could resolve
        to the same stem, and a ZIP with duplicate names is read
        inconsistently across tools.
        """
        buffer = io.BytesIO()
        used: set[str] = set()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            for payslip in payslips:
                name = safe_filename(payslip)
                if name in used:
                    stem, _, ext = name.rpartition(".")
                    name = f"{stem}-{str(payslip.id)[:8]}.{ext}"
                used.add(name)
                archive.writestr(name, self.render_pdf(payslip))
        return buffer.getvalue()

    # -- CSV ---------------------------------------------------------------

    def render_csv(self, payslips: Iterable[Payslip]) -> bytes:
        """One row per payslip, for reconciliation in a spreadsheet.

        Amounts are written unformatted (1234.50, no separators) so Excel and
        Sheets read them as numbers rather than text.
        """
        buffer = io.StringIO()
        writer = csv.writer(buffer, lineterminator="\n")
        writer.writerow(
            [
                "Reference", "Employee Code", "Employee Name", "Department",
                "Job Position", "Period Start", "Period End", "Status",
                "Working Days", "Worked Days", "Leave Days", "Unpaid Leave Days",
                "Overtime Hours", "Basic", "Total Allowances", "Gross",
                "Total Deductions", "Net Pay",
            ]
        )
        for p in payslips:
            employee = p.employee
            writer.writerow(
                [
                    p.reference,
                    employee.employee_code if employee else "",
                    employee.full_name if employee else "",
                    (employee.department if employee else "") or "",
                    (employee.job_position if employee else "") or "",
                    p.period_start.isoformat(),
                    p.period_end.isoformat(),
                    str(p.status),
                    p.working_days, p.worked_days, p.leave_days,
                    p.unpaid_leave_days, p.overtime_hours,
                    p.basic_salary, p.total_allowances, p.gross_salary,
                    p.total_deductions, p.net_salary,
                ]
            )
        # BOM so Excel opens UTF-8 names (accents, Devanagari) correctly.
        return buffer.getvalue().encode("utf-8-sig")

    # -- PDF internals -----------------------------------------------------

    def _org_name(self) -> str:
        return self.organization.name if self.organization else "PeoplePay360"

    def _period_label(self, payslip: Payslip) -> str:
        return f"{_fmt_date(payslip.period_start)} - {_fmt_date(payslip.period_end)}"

    def _styles(self) -> dict[str, ParagraphStyle]:
        base = getSampleStyleSheet()["Normal"]
        mk = lambda **kw: ParagraphStyle(parent=base, **kw)  # noqa: E731
        return {
            "org": mk(name="org", fontName="Helvetica-Bold", fontSize=15,
                      textColor=_BRAND, leading=18),
            "doc": mk(name="doc", fontName="Helvetica", fontSize=8.5,
                      textColor=_MUTED, leading=11),
            "title": mk(name="title", fontName="Helvetica-Bold", fontSize=10.5,
                        textColor=_INK, alignment=TA_RIGHT, leading=13),
            "section": mk(name="section", fontName="Helvetica-Bold", fontSize=8,
                          textColor=_MUTED, leading=10),
            "label": mk(name="label", fontName="Helvetica", fontSize=8,
                        textColor=_MUTED, leading=11),
            "value": mk(name="value", fontName="Helvetica-Bold", fontSize=9,
                        textColor=_INK, leading=12),
            "cell": mk(name="cell", fontName="Helvetica", fontSize=8.5,
                       textColor=_INK, leading=11),
            "note": mk(name="note", fontName="Helvetica", fontSize=7.5,
                       textColor=_MUTED, leading=10),
            "netlabel": mk(name="netlabel", fontName="Helvetica-Bold", fontSize=10,
                           textColor=_INK, leading=13),
            "netvalue": mk(name="netvalue", fontName="Helvetica-Bold", fontSize=14,
                           textColor=_BRAND, alignment=TA_RIGHT, leading=17),
            "words": mk(name="words", fontName="Helvetica-Oblique", fontSize=8,
                        textColor=_MUTED, leading=11),
            "footer": mk(name="footer", fontName="Helvetica", fontSize=7,
                         textColor=_MUTED, alignment=TA_CENTER, leading=9),
        }

    def _story(self, payslip: Payslip) -> list:
        s = self._styles()
        content_w = A4[0] - 32 * mm
        story: list = []

        # Masthead
        story.append(
            Table(
                [[
                    Paragraph(self._org_name(), s["org"]),
                    Paragraph(
                        f"PAYSLIP<br/><font size=8 color='#6B7280'>"
                        f"{self._period_label(payslip)}</font>",
                        s["title"],
                    ),
                ]],
                colWidths=[content_w * 0.6, content_w * 0.4],
                style=TableStyle([
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                    ("LINEBELOW", (0, 0), (-1, -1), 1, _BRAND),
                ]),
            )
        )
        story.append(Spacer(1, 8))
        story.append(self._employee_block(payslip, s, content_w))
        story.append(Spacer(1, 8))
        story.append(self._attendance_block(payslip, s, content_w))
        story.append(Spacer(1, 10))
        story.extend(self._earnings_and_deductions(payslip, s, content_w))
        story.append(Spacer(1, 10))
        story.append(KeepTogether(self._net_block(payslip, s, content_w)))
        story.append(Spacer(1, 14))
        story.append(
            Paragraph(
                "This is a computer-generated payslip and does not require a "
                "signature. Every amount above is produced by the payroll "
                "engine from the salary rules in force for this period; those "
                "rules are stored with the payslip, so this document will "
                "always reproduce identically.",
                s["note"],
            )
        )
        return story

    def _kv_grid(self, pairs, style, content_w, columns: int = 3) -> Table:
        """Label-over-value cells laid out in a fixed-column grid."""
        def cell(label: str, value: str) -> Table:
            # Two stacked rows - label above value - as its own mini table,
            # so each grid slot keeps that pairing when the row wraps.
            return Table(
                [[Paragraph(label, style["label"])], [Paragraph(value, style["value"])]],
                colWidths=[content_w / columns - 8],
                style=TableStyle([
                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
                ]),
            )

        cells = [cell(label, value) for label, value in pairs]
        rows: list[list] = []
        for start in range(0, len(cells), columns):
            chunk = cells[start : start + columns]
            chunk += [cell("", "")] * (columns - len(chunk))
            rows.append(chunk)
        return Table(
            rows,
            colWidths=[content_w / columns] * columns,
            style=TableStyle([
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]),
        )

    def _employee_block(self, payslip: Payslip, s, content_w) -> Table:
        e = payslip.employee
        # Masked to the last four characters: a payslip is emailed, printed
        # and filed, so it must never carry a full account number. Masking
        # keeps the original length so the number stays recognisable to the
        # person it belongs to.
        account = "-"
        if e is not None and e.bank_account_number:
            raw = e.bank_account_number.strip()
            account = "*" * max(0, len(raw) - 4) + raw[-4:] if raw else "-"
        return self._kv_grid(
            [
                ("Employee", e.full_name if e else "-"),
                ("Employee Code", e.employee_code if e else "-"),
                ("Payslip Reference", payslip.reference),
                ("Department", (e.department if e else None) or "-"),
                ("Designation", (e.job_position if e else None) or "-"),
                ("Bank Account", account),
            ],
            s, content_w,
        )

    def _attendance_block(self, payslip: Payslip, s, content_w) -> Table:
        header = Paragraph("ATTENDANCE &amp; PERIOD", s["section"])
        grid = self._kv_grid(
            [
                ("Working Days", _days(payslip.working_days)),
                ("Worked Days", _days(payslip.worked_days)),
                ("Paid Leave", _days(payslip.leave_days)),
                ("Unpaid Leave", _days(payslip.unpaid_leave_days)),
                ("Overtime Hours", _days(payslip.overtime_hours)),
                ("Status", str(payslip.status)),
            ],
            s, content_w,
        )
        return Table(
            [[header], [grid]],
            colWidths=[content_w],
            style=TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), _BAND),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (0, 0), 6),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 4),
                ("BOX", (0, 0), (-1, -1), 0.5, _RULE),
            ]),
        )

    def _line_table(self, title, rows, total_label, total, s, width) -> Table:
        data = [[Paragraph(title, s["section"]), Paragraph("AMOUNT", s["section"])]]
        if rows:
            for name, amount in rows:
                data.append([
                    Paragraph(name, s["cell"]),
                    Paragraph(_money(amount), s["cell"]),
                ])
        else:
            data.append([Paragraph("None", s["cell"]), Paragraph("-", s["cell"])])
        data.append([
            Paragraph(total_label, s["value"]),
            Paragraph(_money(total), s["value"]),
        ])
        return Table(
            data,
            colWidths=[width * 0.62, width * 0.38],
            style=TableStyle([
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LINEBELOW", (0, 0), (-1, 0), 0.75, _INK),
                ("LINEABOVE", (0, -1), (-1, -1), 0.75, _INK),
                ("BACKGROUND", (0, -1), (-1, -1), _BAND),
                ("BOX", (0, 0), (-1, -1), 0.5, _RULE),
                ("INNERGRID", (0, 1), (-1, -2), 0.25, _RULE),
            ]),
        )

    def _earnings_and_deductions(self, payslip: Payslip, s, content_w) -> list:
        earnings, deductions = [], []
        for line in sorted(payslip.lines, key=lambda x: x.sequence):
            if line.category in _SUBTOTAL_CATEGORIES:
                continue
            entry = (line.rule_name_snapshot, line.amount)
            if line.category in _EARNING_CATEGORIES:
                earnings.append(entry)
            elif line.category in _DEDUCTION_CATEGORIES:
                deductions.append(entry)

        col = (content_w - 8) / 2
        side_by_side = Table(
            [[
                self._line_table("EARNINGS", earnings, "Gross Earnings",
                                 payslip.gross_salary, s, col),
                self._line_table("DEDUCTIONS", deductions, "Total Deductions",
                                 payslip.total_deductions, s, col),
            ]],
            colWidths=[col, col],
            style=TableStyle([
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (0, 0), 0),
                ("RIGHTPADDING", (0, 0), (0, 0), 4),
                ("LEFTPADDING", (1, 0), (1, 0), 4),
                ("RIGHTPADDING", (1, 0), (1, 0), 0),
            ]),
        )
        return [side_by_side]

    def _net_block(self, payslip: Payslip, s, content_w) -> Table:
        return Table(
            [
                [
                    Paragraph("NET PAY", s["netlabel"]),
                    Paragraph(f"INR {_money(payslip.net_salary)}", s["netvalue"]),
                ],
                [
                    Paragraph(
                        f"Gross {_money(payslip.gross_salary)} "
                        f"less deductions {_money(payslip.total_deductions)}",
                        s["words"],
                    ),
                    "",
                ],
            ],
            colWidths=[content_w * 0.5, content_w * 0.5],
            style=TableStyle([
                ("SPAN", (0, 1), (1, 1)),
                ("VALIGN", (0, 0), (-1, 0), "MIDDLE"),
                ("BACKGROUND", (0, 0), (-1, -1), _BAND),
                ("BOX", (0, 0), (-1, -1), 1, _BRAND),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, 0), 8),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
            ]),
        )

    def _paint_footer(self, canvas, doc) -> None:
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(_MUTED)
        # Plain ASCII separators: the base-14 Helvetica encoding has no
        # middle dot, so a "·" here prints as a stray glyph.
        canvas.drawCentredString(
            A4[0] / 2,
            10 * mm,
            f"{self._org_name()}   |   Generated by PeoplePay360   |   Page {doc.page}",
        )
        canvas.restoreState()
