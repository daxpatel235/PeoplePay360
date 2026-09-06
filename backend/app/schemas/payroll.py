"""Payroll schemas: salary structures/rules, payruns, payslips, payments,
eligibility, validation, simulation and anomaly detection.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import (
    ComputationType,
    PaymentMethod,
    PaymentStatus,
    PayrunStatus,
    PayslipStatus,
    RuleCategory,
    Severity,
)


# --------------------------------------------------------------------------
# Salary structures / rules
# --------------------------------------------------------------------------


class SalaryRuleBase(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    code: str = Field(min_length=1, max_length=50)
    category: RuleCategory
    sequence: int = Field(ge=0)
    computation_type: ComputationType
    amount: Decimal | None = None
    percentage: Decimal | None = None
    percentage_base: str | None = None
    formula: str | None = None
    active: bool = True
    description: str | None = None
    taxable: bool = True
    contributes_to_gross: bool = True
    contributes_to_net: bool = True

    @field_validator("code")
    @classmethod
    def _upper_code(cls, value: str) -> str:
        return value.strip().upper()


class SalaryRuleCreate(SalaryRuleBase):
    pass


class SalaryRuleUpdate(BaseModel):
    name: str | None = None
    category: RuleCategory | None = None
    sequence: int | None = Field(None, ge=0)
    computation_type: ComputationType | None = None
    amount: Decimal | None = None
    percentage: Decimal | None = None
    percentage_base: str | None = None
    formula: str | None = None
    active: bool | None = None
    description: str | None = None
    taxable: bool | None = None
    contributes_to_gross: bool | None = None
    contributes_to_net: bool | None = None


class SalaryRuleRead(SalaryRuleBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    salary_structure_id: uuid.UUID
    is_archived: bool = False
    archived_at: datetime | None = None
    archive_reason: str | None = None


class SalaryRuleOrderItem(BaseModel):
    rule_id: uuid.UUID
    sequence: int = Field(ge=0)


class SalaryRuleReorder(BaseModel):
    """New execution order for a structure's rules, applied atomically."""

    items: list[SalaryRuleOrderItem] = Field(min_length=1)

    @field_validator("items")
    @classmethod
    def _unique_rules(cls, items: list[SalaryRuleOrderItem]):
        if len({i.rule_id for i in items}) != len(items):
            raise ValueError("Each rule may appear only once.")
        return items


class SalaryStructureBase(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    code: str = Field(min_length=1, max_length=50)
    description: str | None = None
    currency: str = "INR"
    active: bool = True


class SalaryStructureCreate(SalaryStructureBase):
    rules: list[SalaryRuleCreate] = Field(default_factory=list)


class SalaryStructureUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    currency: str | None = None
    active: bool | None = None


class SalaryStructureRead(SalaryStructureBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    rule_count: int
    rules: list[SalaryRuleRead] = Field(default_factory=list)
    is_archived: bool = False
    archived_at: datetime | None = None
    archive_reason: str | None = None


# --------------------------------------------------------------------------
# Payruns
# --------------------------------------------------------------------------


class PayrunCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    salary_structure_id: uuid.UUID
    period_start: date
    period_end: date
    employee_ids: list[uuid.UUID] | None = Field(
        default=None,
        description="Restrict the run to these employees. Omit to include every "
        "eligible active employee.",
    )

    @field_validator("period_end")
    @classmethod
    def _period_order(cls, value: date, info) -> date:
        start = info.data.get("period_start")
        if start and value < start:
            raise ValueError("period_end must not be before period_start.")
        return value


class PayrunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    reference: str
    salary_structure_id: uuid.UUID
    period_start: date
    period_end: date
    status: PayrunStatus
    employee_count: int
    total_gross: Decimal
    total_deductions: Decimal
    total_net: Decimal
    computed_at: datetime | None
    validated_at: datetime | None
    paid_at: datetime | None
    warnings: list[dict[str, Any]] | None = None
    created_at: datetime


class EligibilityReason(BaseModel):
    code: str
    message: str


class EligibleEmployee(BaseModel):
    employee_id: uuid.UUID
    employee_code: str
    full_name: str
    department: str
    contract_id: uuid.UUID
    contract_number: str


class IneligibleEmployee(BaseModel):
    employee_id: uuid.UUID
    employee_code: str
    full_name: str
    department: str
    reasons: list[EligibilityReason]


class EligibilityReport(BaseModel):
    """Structured result of who can and cannot be included in a payrun."""

    period_start: date
    period_end: date
    total_active_employees: int
    eligible: list[EligibleEmployee]
    ineligible: list[IneligibleEmployee]

    @property
    def eligible_count(self) -> int:
        return len(self.eligible)

    @property
    def ineligible_count(self) -> int:
        return len(self.ineligible)


class ComputeResult(BaseModel):
    payrun: PayrunRead
    generated: int
    skipped: list[IneligibleEmployee]


class ValidationCheck(BaseModel):
    code: str
    severity: Severity
    title: str
    message: str
    entity_type: str | None = None
    entity_id: str | None = None
    resolution_hint: str | None = None


class ValidationReport(BaseModel):
    can_validate: bool
    checks: list[ValidationCheck]
    error_count: int
    warning_count: int


class MarkPaidRequest(BaseModel):
    payment_date: date | None = None
    payment_method: PaymentMethod = PaymentMethod.BANK_TRANSFER
    transaction_reference: str | None = None


# --------------------------------------------------------------------------
# Payslips / payments
# --------------------------------------------------------------------------


class PayslipLineRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    rule_name_snapshot: str
    rule_code_snapshot: str
    category: str
    sequence: int
    base_amount: Decimal | None
    percentage: Decimal | None
    amount: Decimal
    computation_type_snapshot: str
    formula_snapshot: str | None
    explanation: str | None


class PayslipRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference: str
    employee_id: uuid.UUID
    payrun_id: uuid.UUID | None
    contract_id: uuid.UUID | None
    salary_structure_id: uuid.UUID | None
    period_start: date
    period_end: date
    working_days: Decimal
    worked_days: Decimal
    leave_days: Decimal
    unpaid_leave_days: Decimal
    overtime_hours: Decimal
    basic_salary: Decimal
    gross_salary: Decimal
    total_allowances: Decimal
    total_deductions: Decimal
    net_salary: Decimal
    status: PayslipStatus
    warnings: list[dict[str, Any]] | None = None
    lines: list[PayslipLineRead] = Field(default_factory=list)


class PaymentUpdate(BaseModel):
    """Settlement outcome only.

    Amount, employee and payslip are deliberately absent: a payment must
    always match the payslip that produced it.
    """

    status: PaymentStatus | None = None
    payment_date: date | None = None
    payment_method: PaymentMethod | None = None
    transaction_reference: str | None = None
    notes: str | None = None


class PaymentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    payslip_id: uuid.UUID
    employee_id: uuid.UUID
    amount: Decimal
    payment_date: date | None
    payment_method: PaymentMethod
    transaction_reference: str | None
    status: PaymentStatus
    notes: str | None


class PaymentImportRowError(BaseModel):
    row: int
    message: str
    data: dict[str, Any] | None = None


class PaymentImportResult(BaseModel):
    total_rows: int
    successful_count: int
    failed_count: int
    created_count: int
    updated_count: int
    errors: list[PaymentImportRowError] = []
    payments: list[PaymentRead] = []



# --------------------------------------------------------------------------
# Simulation
# --------------------------------------------------------------------------


class SimulateRequest(BaseModel):
    """Non-destructive: never writes a payslip or touches a payrun."""

    employee_id: uuid.UUID
    period_start: date
    period_end: date
    override_wage: Decimal | None = Field(
        None, description="Hypothetical monthly wage; leave empty to use the contract's."
    )
    override_structure_id: uuid.UUID | None = Field(
        None, description="Hypothetical salary structure; leave empty to use the resolved one."
    )
    override_rule_amounts: dict[str, Decimal] | None = Field(
        None, description="Rule code -> hypothetical fixed amount, applied only to the "
        "in-memory copy used for this simulation."
    )

    @field_validator("period_end")
    @classmethod
    def _period_order(cls, value: date, info) -> date:
        start = info.data.get("period_start")
        if start and value < start:
            raise ValueError("period_end must not be before period_start.")
        return value


class SimulateResult(BaseModel):
    employee_id: uuid.UUID
    period_start: date
    period_end: date
    baseline: dict[str, Any]
    simulated: dict[str, Any]
    delta: dict[str, Any]
    warnings: list[dict[str, Any]]


class AnomalyRead(BaseModel):
    code: str
    severity: Severity
    employee_id: uuid.UUID
    employee_code: str
    full_name: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)
