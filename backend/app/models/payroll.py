"""Payroll models: salary structures/rules, payruns, payslips, payments.

Payslips carry immutable snapshots (rule text, formulas, contract context) so
that editing a salary rule later can never rewrite finalized payroll history.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import GUID, Base, JSONBType, TZDateTime
from app.models.base import (
    ArchivableMixin,
    OrgScopedMixin,
    TimestampMixin,
    UUIDMixin,
)
from app.models.enums import (
    ComputationType,
    PaymentMethod,
    PaymentStatus,
    PayrunStatus,
    PayslipStatus,
    RuleCategory,
)

if TYPE_CHECKING:
    from app.models.hr import Contract, Employee


class SalaryStructure(OrgScopedMixin, ArchivableMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "salary_structures"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_structure_org_code"),
    )

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    code: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(Text)
    currency: Mapped[str] = mapped_column(String(10), default="INR", nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    rules: Mapped[list["SalaryRule"]] = relationship(
        back_populates="salary_structure",
        cascade="all, delete-orphan",
        order_by="SalaryRule.sequence",
        lazy="selectin",
    )
    contracts: Mapped[list["Contract"]] = relationship(back_populates="salary_structure")
    payruns: Mapped[list["Payrun"]] = relationship(back_populates="salary_structure")

    @property
    def rule_count(self) -> int:
        return len(self.rules)


class SalaryRule(ArchivableMixin, UUIDMixin, TimestampMixin, Base):
    """A single configurable salary component.

    Rules are never hardcoded in the engine: the engine loads the active rules
    of the structure in `sequence` order and evaluates whatever it finds.
    """

    __tablename__ = "salary_rules"
    __table_args__ = (
        UniqueConstraint("salary_structure_id", "code", name="uq_rule_structure_code"),
        Index("ix_rule_structure_sequence", "salary_structure_id", "sequence"),
        CheckConstraint("sequence >= 0", name="ck_rule_sequence_non_negative"),
    )

    salary_structure_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("salary_structures.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    code: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(30), nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)

    computation_type: Mapped[str] = mapped_column(String(20), nullable=False)
    amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    percentage: Mapped[Decimal | None] = mapped_column(Numeric(7, 3))
    # Variable name the percentage applies to, e.g. "basic".
    percentage_base: Mapped[str | None] = mapped_column(String(50))
    formula: Mapped[str | None] = mapped_column(Text)

    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    taxable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    contributes_to_gross: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
    contributes_to_net: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    salary_structure: Mapped[SalaryStructure] = relationship(back_populates="rules")


class Payrun(OrgScopedMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "payruns"
    __table_args__ = (
        CheckConstraint("period_end >= period_start", name="ck_payrun_period_order"),
        Index("ix_payrun_period", "period_start", "period_end"),
        UniqueConstraint("organization_id", "reference", name="uq_payrun_org_reference"),
    )

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    reference: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    salary_structure_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("salary_structures.id", ondelete="RESTRICT"), nullable=False
    )
    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)

    status: Mapped[str] = mapped_column(
        String(30), default=PayrunStatus.DRAFT, nullable=False, index=True
    )

    employee_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_gross: Mapped[Decimal] = mapped_column(
        Numeric(16, 2), default=Decimal("0"), nullable=False
    )
    total_deductions: Mapped[Decimal] = mapped_column(
        Numeric(16, 2), default=Decimal("0"), nullable=False
    )
    total_net: Mapped[Decimal] = mapped_column(
        Numeric(16, 2), default=Decimal("0"), nullable=False
    )

    created_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL")
    )
    computed_at: Mapped[datetime | None] = mapped_column(TZDateTime())
    validated_at: Mapped[datetime | None] = mapped_column(TZDateTime())
    validated_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL")
    )
    paid_at: Mapped[datetime | None] = mapped_column(TZDateTime())
    paid_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL")
    )

    warnings: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONBType())

    salary_structure: Mapped[SalaryStructure] = relationship(back_populates="payruns")
    payslips: Mapped[list["Payslip"]] = relationship(
        back_populates="payrun", cascade="all, delete-orphan"
    )


class Payslip(OrgScopedMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "payslips"
    __table_args__ = (
        # Database-level duplicate protection, complementing service checks.
        # employee_id is itself org-scoped, so this alone cannot cross tenants.
        UniqueConstraint(
            "employee_id", "period_start", "period_end", name="uq_payslip_employee_period"
        ),
        UniqueConstraint("organization_id", "reference", name="uq_payslip_org_reference"),
        Index("ix_payslip_payrun", "payrun_id"),
    )

    reference: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    payrun_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("payruns.id", ondelete="CASCADE")
    )
    contract_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("contracts.id", ondelete="RESTRICT")
    )
    salary_structure_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("salary_structures.id", ondelete="RESTRICT")
    )

    period_start: Mapped[date] = mapped_column(Date, nullable=False)
    period_end: Mapped[date] = mapped_column(Date, nullable=False)

    working_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    worked_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    leave_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    unpaid_leave_days: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    overtime_hours: Mapped[Decimal] = mapped_column(
        Numeric(8, 2), default=Decimal("0"), nullable=False
    )

    basic_salary: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), nullable=False
    )
    gross_salary: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), nullable=False
    )
    total_allowances: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), nullable=False
    )
    total_deductions: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), nullable=False
    )
    net_salary: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), nullable=False
    )

    status: Mapped[str] = mapped_column(
        String(30), default=PayslipStatus.DRAFT, nullable=False, index=True
    )

    # Immutable record of how this payslip was produced.
    calculation_snapshot: Mapped[dict[str, Any] | None] = mapped_column(JSONBType())
    warnings: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONBType())

    validated_at: Mapped[datetime | None] = mapped_column(TZDateTime())

    employee: Mapped["Employee"] = relationship(back_populates="payslips")
    payrun: Mapped[Payrun | None] = relationship(back_populates="payslips")
    contract: Mapped["Contract | None"] = relationship()
    salary_structure: Mapped[SalaryStructure | None] = relationship()
    lines: Mapped[list["PayslipLine"]] = relationship(
        back_populates="payslip",
        cascade="all, delete-orphan",
        order_by="PayslipLine.sequence",
        lazy="selectin",
    )
    payments: Mapped[list["Payment"]] = relationship(back_populates="payslip")


class PayslipLine(UUIDMixin, TimestampMixin, Base):
    """One computed salary component, with the rule text snapshotted."""

    __tablename__ = "payslip_lines"
    __table_args__ = (Index("ix_payslip_line_order", "payslip_id", "sequence"),)

    payslip_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("payslips.id", ondelete="CASCADE"), nullable=False
    )
    # Kept nullable + SET NULL: deleting a rule must not delete payroll history.
    salary_rule_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("salary_rules.id", ondelete="SET NULL")
    )

    rule_name_snapshot: Mapped[str] = mapped_column(String(150), nullable=False)
    rule_code_snapshot: Mapped[str] = mapped_column(String(50), nullable=False)
    category: Mapped[str] = mapped_column(String(30), nullable=False)
    sequence: Mapped[int] = mapped_column(Integer, nullable=False)

    base_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    percentage: Mapped[Decimal | None] = mapped_column(Numeric(7, 3))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)

    computation_type_snapshot: Mapped[str] = mapped_column(String(20), nullable=False)
    formula_snapshot: Mapped[str | None] = mapped_column(Text)
    explanation: Mapped[str | None] = mapped_column(Text)

    payslip: Mapped[Payslip] = relationship(back_populates="lines")


class Payment(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "payments"

    payslip_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("payslips.id", ondelete="CASCADE"), nullable=False, index=True
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    payment_date: Mapped[date | None] = mapped_column(Date)
    payment_method: Mapped[str] = mapped_column(
        String(30), default=PaymentMethod.BANK_TRANSFER, nullable=False
    )
    transaction_reference: Mapped[str | None] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(
        String(30), default=PaymentStatus.PENDING, nullable=False, index=True
    )
    notes: Mapped[str | None] = mapped_column(Text)

    payslip: Mapped[Payslip] = relationship(back_populates="payments")


class EmailDeliveryLog(UUIDMixin, TimestampMixin, Base):
    """Offline-friendly record of payslip delivery attempts."""

    __tablename__ = "email_delivery_logs"

    payslip_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("payslips.id", ondelete="SET NULL"), index=True
    )
    recipient: Mapped[str] = mapped_column(String(255), nullable=False)
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    mode: Mapped[str] = mapped_column(String(20), nullable=False)
    error: Mapped[str | None] = mapped_column(Text)
    sent_at: Mapped[datetime | None] = mapped_column(TZDateTime())
