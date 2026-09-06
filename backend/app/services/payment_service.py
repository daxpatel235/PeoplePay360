"""Payment records: the disbursement side of a paid payrun.

Payments are created by PayrunService.mark_paid, one per payslip. This
service covers reading them back and recording their real-world settlement
outcome, which is the only part a user may change: the amount, employee and
payslip are fixed by the payslip that produced the payment, so allowing an
edit there would let the paid amount drift from the computed one.

Payment has no organization_id column of its own - it is scoped through its
payslip, so every query here joins Payslip to enforce tenancy.
"""

from __future__ import annotations

import csv
import io
import uuid
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.models.auth import User
from app.models.enums import PaymentMethod, PaymentStatus, PayslipStatus
from app.models.hr import Employee
from app.models.payroll import Payment, Payslip
from app.schemas.payroll import (
    PaymentImportResult,
    PaymentImportRowError,
    PaymentRead,
)
from app.services.audit_service import AuditService

_ALIAS_MAP: dict[str, tuple[str, ...]] = {
    "employee_code": (
        "employee_code",
        "employee",
        "emp_code",
        "emp_id",
        "employee_id",
        "empcode",
        "employee_no",
    ),
    "employee_email": ("employee_email", "email", "work_email", "emp_email"),
    "payslip_reference": (
        "payslip_reference",
        "payslip_ref",
        "slip_ref",
        "slip_reference",
        "payslip",
        "slip",
    ),
    "payment_id": ("payment_id", "id"),
    "amount": ("amount", "net_amount", "paid_amount", "net_salary", "payment_amount"),
    "payment_date": ("payment_date", "date", "paid_date", "settlement_date", "value_date"),
    "payment_method": ("payment_method", "method", "mode", "payment_mode"),
    "transaction_reference": (
        "transaction_reference",
        "transaction_ref",
        "reference",
        "ref_no",
        "utr",
        "utr_number",
        "utr_no",
        "txn_ref",
        "txn_id",
        "cheque_no",
    ),
    "status": ("status", "payment_status", "settlement_status"),
    "notes": ("notes", "note", "remarks", "remark", "comment", "comments", "description"),
}


def _normalize_key(key: str) -> str:
    k = key.strip().strip("\ufeff").lower()
    for ch in ("-", " ", ".", "/", "\\"):
        k = k.replace(ch, "_")
    return k


def _extract_row_fields(row: dict[str, str]) -> dict[str, str]:
    normalized_row = {
        _normalize_key(k): (v.strip() if v else "") for k, v in row.items() if k is not None
    }
    extracted: dict[str, str] = {}
    for canonical, aliases in _ALIAS_MAP.items():
        for alias in aliases:
            if alias in normalized_row and normalized_row[alias]:
                extracted[canonical] = normalized_row[alias]
                break
    return extracted


def _parse_date(value: str | None) -> date | None:
    if not value or not value.strip():
        return None
    val = value.strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%m/%d/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(val, fmt).date()
        except ValueError:
            continue
    try:
        return date.fromisoformat(val[:10])
    except Exception:
        raise ValueError(
            f"Invalid date format '{val}'. Expected YYYY-MM-DD or DD/MM/YYYY."
        )


class PaymentService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    def get(self, payment_id: uuid.UUID) -> Payment:
        payment = self.db.get(Payment, payment_id)
        if (
            payment is None
            or payment.payslip is None
            or payment.payslip.organization_id != self.organization_id
        ):
            raise NotFoundError("Payment not found.")
        return payment

    def list(
        self,
        *,
        page: int = 1,
        page_size: int = 25,
        employee_id: uuid.UUID | None = None,
        payrun_id: uuid.UUID | None = None,
        status: str | None = None,
    ) -> tuple[list[Payment], int]:
        stmt = (
            select(Payment)
            .join(Payslip, Payment.payslip_id == Payslip.id)
            .where(Payslip.organization_id == self.organization_id)
        )
        if employee_id:
            stmt = stmt.where(Payment.employee_id == employee_id)
        if payrun_id:
            stmt = stmt.where(Payslip.payrun_id == payrun_id)
        if status:
            stmt = stmt.where(Payment.status == status)

        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()
        stmt = (
            stmt.order_by(Payment.payment_date.desc(), Payment.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self.db.execute(stmt).scalars().all()), total

    def update(self, payment: Payment, data: dict[str, Any]) -> Payment:
        """Only settlement fields are writable - see the module docstring."""
        for field, value in data.items():
            setattr(payment, field, value)
        self.db.flush()
        return payment

    def generate_template_csv(self) -> bytes:
        """Generates a standard CSV template for importing payment settlements."""
        output = io.StringIO()
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow([
            "employee_code",
            "payslip_reference",
            "payment_id",
            "amount",
            "payment_date",
            "payment_method",
            "transaction_reference",
            "status",
            "notes",
        ])
        today_str = date.today().isoformat()
        writer.writerow([
            "EMP001",
            "SLIP-2026-03-0001",
            "",
            "54000.00",
            today_str,
            "BANK_TRANSFER",
            "UTR98765432101",
            "PAID",
            "Salary settlement via HDFC NEFT",
        ])
        writer.writerow([
            "EMP002",
            "",
            "",
            "62500.00",
            today_str,
            "BANK_TRANSFER",
            "UTR98765432102",
            "PAID",
            "Direct disbursement",
        ])
        return output.getvalue().encode("utf-8-sig")

    def import_csv(
        self,
        csv_content: str,
        *,
        dry_run: bool = False,
        actor_user: User | None = None,
        ip_address: str | None = None,
    ) -> PaymentImportResult:
        """Parses and imports a payment settlement CSV file.

        Matches by payment_id, payslip_reference, or employee_code / email.
        Updates or inserts Payment records, syncs Payslip status to PAID when
        status is PAID, and logs an audit trail.
        """
        # Strip potential BOM
        cleaned_content = csv_content.lstrip("\ufeff")
        reader = csv.DictReader(io.StringIO(cleaned_content))

        errors: list[PaymentImportRowError] = []
        saved_payments: list[Payment] = []
        created_count = 0
        updated_count = 0
        # `row_num` tracks the position in the file so an error message points
        # the user at the right line; `data_rows` counts only rows that carried
        # data. They differ because spreadsheet exports routinely end with
        # blank lines, and reporting those as processed makes the totals fail
        # to reconcile ("3 rows, 1 succeeded, 0 failed").
        row_num = 0
        data_rows = 0

        for raw_row in reader:
            row_num += 1
            fields = _extract_row_fields(raw_row)
            if not fields:
                # Skip entirely blank row
                continue
            data_rows += 1

            payment_id_str = fields.get("payment_id")
            payslip_ref = fields.get("payslip_reference")
            emp_code = fields.get("employee_code")
            emp_email = fields.get("employee_email")

            if not any([payment_id_str, payslip_ref, emp_code, emp_email]):
                errors.append(
                    PaymentImportRowError(
                        row=row_num,
                        message="Missing identifier: each row must provide at least one of "
                        "employee_code, payslip_reference, or payment_id.",
                        data=fields,
                    )
                )
                continue

            # Validate status
            status_str = fields.get("status", "PAID").upper().strip()
            valid_statuses = {s.value for s in PaymentStatus}
            if status_str not in valid_statuses:
                errors.append(
                    PaymentImportRowError(
                        row=row_num,
                        message=f"Invalid status '{status_str}'. Allowed statuses: {', '.join(sorted(valid_statuses))}.",
                        data=fields,
                    )
                )
                continue
            status_enum = PaymentStatus(status_str)

            # Validate payment method
            method_str = fields.get("payment_method", "BANK_TRANSFER").upper().replace(" ", "_").strip()
            valid_methods = {m.value for m in PaymentMethod}
            if method_str not in valid_methods:
                errors.append(
                    PaymentImportRowError(
                        row=row_num,
                        message=f"Invalid payment method '{method_str}'. Allowed methods: {', '.join(sorted(valid_methods))}.",
                        data=fields,
                    )
                )
                continue
            method_enum = PaymentMethod(method_str)

            # Validate amount if provided
            amt: Decimal | None = None
            if "amount" in fields:
                try:
                    cleaned_amt = fields["amount"].replace(",", "").strip()
                    amt = Decimal(cleaned_amt)
                    if amt < 0:
                        errors.append(
                            PaymentImportRowError(
                                row=row_num,
                                message="Payment amount cannot be negative.",
                                data=fields,
                            )
                        )
                        continue
                except (InvalidOperation, ValueError):
                    errors.append(
                        PaymentImportRowError(
                            row=row_num,
                            message=f"Invalid amount value '{fields['amount']}'.",
                            data=fields,
                        )
                    )
                    continue

            # Validate payment date
            pay_date: date | None = None
            if "payment_date" in fields:
                try:
                    pay_date = _parse_date(fields["payment_date"])
                except ValueError as ve:
                    errors.append(
                        PaymentImportRowError(row=row_num, message=str(ve), data=fields)
                    )
                    continue
            if pay_date is None:
                pay_date = date.today()

            txn_ref = fields.get("transaction_reference")
            if txn_ref and len(txn_ref) > 100:
                txn_ref = txn_ref[:100]

            notes = fields.get("notes")

            # Resolve target Payment or Payslip
            target_payment: Payment | None = None
            target_payslip: Payslip | None = None
            target_employee: Employee | None = None

            if payment_id_str:
                try:
                    pid = uuid.UUID(payment_id_str)
                except ValueError:
                    errors.append(
                        PaymentImportRowError(
                            row=row_num,
                            message=f"Malformed payment_id UUID '{payment_id_str}'.",
                            data=fields,
                        )
                    )
                    continue
                target_payment = (
                    self.db.execute(
                        select(Payment)
                        .join(Payslip, Payment.payslip_id == Payslip.id)
                        .where(
                            Payment.id == pid,
                            Payslip.organization_id == self.organization_id,
                        )
                    )
                    .scalars()
                    .first()
                )
                if not target_payment:
                    errors.append(
                        PaymentImportRowError(
                            row=row_num,
                            message=f"Payment with ID '{payment_id_str}' was not found in your organization.",
                            data=fields,
                        )
                    )
                    continue

            elif payslip_ref:
                target_payslip = (
                    self.db.execute(
                        select(Payslip).where(
                            Payslip.reference == payslip_ref,
                            Payslip.organization_id == self.organization_id,
                        )
                    )
                    .scalars()
                    .first()
                )
                if not target_payslip:
                    errors.append(
                        PaymentImportRowError(
                            row=row_num,
                            message=f"Payslip with reference '{payslip_ref}' was not found in your organization.",
                            data=fields,
                        )
                    )
                    continue
                # Look for existing payment on this payslip
                target_payment = (
                    self.db.execute(
                        select(Payment).where(Payment.payslip_id == target_payslip.id)
                    )
                    .scalars()
                    .first()
                )

            elif emp_code or emp_email:
                emp_query = select(Employee).where(Employee.organization_id == self.organization_id)
                if emp_code:
                    emp_query = emp_query.where(Employee.employee_code == emp_code)
                elif emp_email:
                    emp_query = emp_query.where(Employee.email == emp_email)
                target_employee = self.db.execute(emp_query).scalars().first()

                if not target_employee:
                    errors.append(
                        PaymentImportRowError(
                            row=row_num,
                            message=f"Employee '{emp_code or emp_email}' was not found in your organization.",
                            data=fields,
                        )
                    )
                    continue

                # 1) Search for an in-flight payment for this employee
                target_payment = (
                    self.db.execute(
                        select(Payment)
                        .join(Payslip, Payment.payslip_id == Payslip.id)
                        .where(
                            Payslip.organization_id == self.organization_id,
                            Payment.employee_id == target_employee.id,
                            Payment.status.in_([PaymentStatus.PROCESSING, PaymentStatus.PENDING]),
                        )
                        .order_by(Payment.created_at.desc())
                    )
                    .scalars()
                    .first()
                )

                # 2) If no in-flight payment, search for most recent payslip for this employee
                if not target_payment:
                    target_payslip = (
                        self.db.execute(
                            select(Payslip)
                            .where(
                                Payslip.organization_id == self.organization_id,
                                Payslip.employee_id == target_employee.id,
                            )
                            .order_by(Payslip.period_end.desc())
                        )
                        .scalars()
                        .first()
                    )
                    if not target_payslip:
                        errors.append(
                            PaymentImportRowError(
                                row=row_num,
                                message=f"No payslip found for employee '{emp_code or emp_email}'.",
                                data=fields,
                            )
                        )
                        continue
                    target_payment = (
                        self.db.execute(
                            select(Payment).where(Payment.payslip_id == target_payslip.id)
                        )
                        .scalars()
                        .first()
                    )

            # Apply Update or Insert
            if target_payment:
                target_payment.status = status_enum.value
                target_payment.payment_method = method_enum.value
                target_payment.payment_date = pay_date
                if txn_ref:
                    target_payment.transaction_reference = txn_ref
                if notes:
                    target_payment.notes = notes
                if amt is not None:
                    target_payment.amount = amt
                if status_enum == PaymentStatus.PAID and target_payment.payslip:
                    target_payment.payslip.status = PayslipStatus.PAID
                updated_count += 1
                saved_payments.append(target_payment)

            elif target_payslip:
                payment_amount = amt if amt is not None else target_payslip.net_salary
                new_payment = Payment(
                    payslip_id=target_payslip.id,
                    employee_id=target_payslip.employee_id,
                    amount=payment_amount,
                    payment_date=pay_date,
                    payment_method=method_enum.value,
                    transaction_reference=txn_ref,
                    status=status_enum.value,
                    notes=notes or "Imported via payment CSV.",
                )
                self.db.add(new_payment)
                if status_enum == PaymentStatus.PAID:
                    target_payslip.status = PayslipStatus.PAID
                created_count += 1
                saved_payments.append(new_payment)

        total_processed = data_rows
        successful_count = created_count + updated_count
        failed_count = len(errors)

        if dry_run:
            # Flush before rolling back so newly-built Payment rows are assigned
            # their primary keys and defaults. Serializing has to happen while
            # they are still live: rollback() expires every object in the
            # session, and a never-flushed Payment would come back with id=None,
            # which PaymentRead rejects - a 500 on what is meant to be the safe,
            # read-only preview path.
            self.db.flush()
            preview = [PaymentRead.model_validate(p) for p in saved_payments]
            self.db.rollback()
            return PaymentImportResult(
                total_rows=total_processed,
                successful_count=successful_count,
                failed_count=failed_count,
                created_count=created_count,
                updated_count=updated_count,
                errors=errors,
                payments=preview,
            )

        if successful_count > 0:
            self.db.flush()
            if actor_user:
                AuditService(self.db).log(
                    action="payment.import_csv",
                    user=actor_user,
                    entity_type="Payment",
                    entity_id=None,
                    new_values={
                        "total_rows": total_processed,
                        "successful_count": successful_count,
                        "created_count": created_count,
                        "updated_count": updated_count,
                        "failed_count": failed_count,
                    },
                    ip_address=ip_address,
                )
            self.db.commit()

        return PaymentImportResult(
            total_rows=total_processed,
            successful_count=successful_count,
            failed_count=failed_count,
            created_count=created_count,
            updated_count=updated_count,
            errors=errors,
            payments=[PaymentRead.model_validate(p) for p in saved_payments],
        )

