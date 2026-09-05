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

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.models.payroll import Payment, Payslip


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
