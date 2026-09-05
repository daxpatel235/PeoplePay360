"""Salary structure and rule configuration.

These are the screens the payroll engine actually reads: the engine loads a
structure's active rules in `sequence` order and evaluates whatever it
finds, so editing a rule here genuinely changes future payslips.

Two protections matter:
- a structure used by a *finalized* payrun must not be deleted; its payslips
  already carry immutable snapshots, but the structure is still referenced;
- FORMULA and PERCENTAGE rules are validated on save, so a typo surfaces at
  configuration time rather than halfway through computing a pay run.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import (
    ConflictError,
    FormulaEvaluationError,
    InvalidSalaryRuleError,
    NotFoundError,
)
from app.core.tenancy import scoped
from app.engines.formula import validate_formula
from app.models.enums import ComputationType
from app.models.payroll import Payrun, SalaryRule, SalaryStructure


class SalaryStructureService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    # -- structures ----------------------------------------------------------

    def get(self, structure_id: uuid.UUID) -> SalaryStructure:
        structure = self.db.get(SalaryStructure, structure_id)
        if structure is None or structure.organization_id != self.organization_id:
            raise NotFoundError("Salary structure not found.")
        return structure

    def list(
        self, *, page: int = 1, page_size: int = 25, active_only: bool = False
    ) -> tuple[list[SalaryStructure], int]:
        stmt = scoped(select(SalaryStructure), SalaryStructure, self.organization_id)
        if active_only:
            stmt = stmt.where(SalaryStructure.active.is_(True))

        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()
        stmt = (
            stmt.order_by(SalaryStructure.name)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self.db.execute(stmt).scalars().all()), total

    def create(self, data: dict[str, Any]) -> SalaryStructure:
        rules_data = data.pop("rules", []) or []

        code = (data.get("code") or "").strip().upper()
        if self._code_taken(code):
            raise ConflictError(f"Salary structure code {code} is already in use.")
        data["code"] = code
        data["organization_id"] = self.organization_id

        structure = SalaryStructure(**data)
        self.db.add(structure)
        self.db.flush()

        seen_codes: set[str] = set()
        for rule_data in rules_data:
            payload = dict(rule_data)
            rule_code = payload["code"].strip().upper()
            if rule_code in seen_codes:
                raise ConflictError(f"Duplicate rule code {rule_code} in this structure.")
            seen_codes.add(rule_code)

            payload["code"] = rule_code
            _validate_rule(payload)
            self.db.add(SalaryRule(salary_structure_id=structure.id, **payload))

        self.db.flush()
        self.db.refresh(structure)
        return structure

    def update(self, structure: SalaryStructure, data: dict[str, Any]) -> SalaryStructure:
        for field, value in data.items():
            setattr(structure, field, value)
        self.db.flush()
        return structure

    def delete(self, structure: SalaryStructure) -> None:
        used = self.db.execute(
            select(func.count())
            .select_from(Payrun)
            .where(Payrun.salary_structure_id == structure.id)
        ).scalar_one()
        if used:
            raise ConflictError(
                "Salary structure is used by one or more payruns and cannot be "
                "deleted. Deactivate it instead.",
                code="STRUCTURE_IN_USE",
            )
        self.db.delete(structure)
        self.db.flush()

    # -- rules ---------------------------------------------------------------

    def get_rule(self, structure: SalaryStructure, rule_id: uuid.UUID) -> SalaryRule:
        rule = self.db.get(SalaryRule, rule_id)
        if rule is None or rule.salary_structure_id != structure.id:
            raise NotFoundError("Salary rule not found.")
        return rule

    def add_rule(self, structure: SalaryStructure, data: dict[str, Any]) -> SalaryRule:
        payload = dict(data)
        payload["code"] = payload["code"].strip().upper()

        if self._rule_code_taken(structure.id, payload["code"]):
            raise ConflictError(
                f"Rule code {payload['code']} already exists in this structure."
            )
        _validate_rule(payload)

        rule = SalaryRule(salary_structure_id=structure.id, **payload)
        self.db.add(rule)
        self.db.flush()
        return rule

    def update_rule(self, rule: SalaryRule, data: dict[str, Any]) -> SalaryRule:
        merged = {
            "computation_type": data.get("computation_type", rule.computation_type),
            "amount": data.get("amount", rule.amount),
            "percentage": data.get("percentage", rule.percentage),
            "percentage_base": data.get("percentage_base", rule.percentage_base),
            "formula": data.get("formula", rule.formula),
        }
        _validate_rule(merged)

        for field, value in data.items():
            setattr(rule, field, value)
        self.db.flush()
        return rule

    def delete_rule(self, rule: SalaryRule) -> None:
        """Safe at any time: PayslipLine.salary_rule_id is ON DELETE SET NULL
        and each line already snapshots the rule's name, code and formula, so
        historical payslips stay fully readable after the rule is gone."""
        self.db.delete(rule)
        self.db.flush()

    def reorder_rules(
        self, structure: SalaryStructure, sequence_by_rule_id: dict[uuid.UUID, int]
    ) -> list[SalaryRule]:
        """Rules execute in `sequence` order and later rules build on earlier
        totals, so reordering is a first-class operation rather than a series
        of individual edits."""
        rules = {r.id: r for r in structure.rules}
        unknown = set(sequence_by_rule_id) - set(rules)
        if unknown:
            raise NotFoundError(
                f"{len(unknown)} rule id(s) do not belong to this structure."
            )
        for rule_id, sequence in sequence_by_rule_id.items():
            if sequence < 0:
                raise InvalidSalaryRuleError("Sequence must be zero or greater.")
            rules[rule_id].sequence = sequence
        self.db.flush()
        return sorted(rules.values(), key=lambda r: r.sequence)

    # -- internals -----------------------------------------------------------

    def _code_taken(self, code: str) -> bool:
        stmt = scoped(
            select(SalaryStructure), SalaryStructure, self.organization_id
        ).where(SalaryStructure.code == code)
        return self.db.execute(stmt).scalars().first() is not None

    def _rule_code_taken(self, structure_id: uuid.UUID, code: str) -> bool:
        stmt = (
            select(SalaryRule)
            .where(SalaryRule.salary_structure_id == structure_id)
            .where(SalaryRule.code == code)
        )
        return self.db.execute(stmt).scalars().first() is not None


def _validate_rule(data: dict[str, Any]) -> None:
    """Fails a misconfigured rule at save time, not mid-pay-run."""
    computation = data.get("computation_type")

    if computation == ComputationType.FIXED:
        if data.get("amount") is None:
            raise InvalidSalaryRuleError("A FIXED rule requires an `amount`.")

    elif computation == ComputationType.PERCENTAGE:
        if data.get("percentage") is None:
            raise InvalidSalaryRuleError("A PERCENTAGE rule requires a `percentage`.")
        if not data.get("percentage_base"):
            raise InvalidSalaryRuleError(
                "A PERCENTAGE rule requires a `percentage_base` naming the "
                "variable it applies to (for example `basic`)."
            )

    elif computation == ComputationType.FORMULA:
        formula = data.get("formula")
        if not formula or not str(formula).strip():
            raise InvalidSalaryRuleError("A FORMULA rule requires a `formula`.")
        # Validated through the very engine payroll will use, so an unsafe or
        # malformed expression is rejected on save rather than blowing up
        # mid-pay-run.
        try:
            validate_formula(str(formula))
        except FormulaEvaluationError as exc:
            raise InvalidSalaryRuleError(exc.message, details=exc.details) from exc
