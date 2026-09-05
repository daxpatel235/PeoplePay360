"""Deterministic payroll calculation engine.

The engine holds no salary knowledge of its own. It loads the active rules of
the selected salary structure in ``sequence`` order and evaluates whatever it
finds, so changing a rule in the UI genuinely changes future payroll.

Every line records how it was produced (base, rate, formula, explanation) so
the result is fully explainable and can be snapshotted onto the payslip.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.core.exceptions import InvalidSalaryRuleError
from app.engines.context import CalculationContext
from app.engines.formula import evaluate_formula
from app.models.enums import ComputationType, RuleCategory
from app.models.payroll import SalaryRule, SalaryStructure

ZERO = Decimal("0")
MONEY = Decimal("0.01")


def money(value: Decimal) -> Decimal:
    return Decimal(value).quantize(MONEY, rounding=ROUND_HALF_UP)


@dataclass
class CalculatedLine:
    """One computed salary component with full provenance."""

    rule_id: str | None
    code: str
    name: str
    category: str
    sequence: int
    computation_type: str
    base_amount: Decimal | None
    percentage: Decimal | None
    formula: str | None
    amount: Decimal
    explanation: str

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        for key in ("base_amount", "percentage", "amount"):
            value = data.get(key)
            data[key] = None if value is None else str(value)
        return data


@dataclass
class PayrollResult:
    lines: list[CalculatedLine] = field(default_factory=list)
    basic: Decimal = ZERO
    gross: Decimal = ZERO
    total_allowances: Decimal = ZERO
    total_deductions: Decimal = ZERO
    net: Decimal = ZERO
    warnings: list[dict[str, str]] = field(default_factory=list)
    context_summary: dict[str, Any] = field(default_factory=dict)

    def snapshot(self) -> dict[str, Any]:
        """Immutable record stored on the payslip."""
        return {
            "lines": [line.to_dict() for line in self.lines],
            "totals": {
                "basic": str(self.basic),
                "gross": str(self.gross),
                "total_allowances": str(self.total_allowances),
                "total_deductions": str(self.total_deductions),
                "net": str(self.net),
            },
            "context": self.context_summary,
            "warnings": self.warnings,
        }


class PayrollEngine:
    """Executes an ordered salary structure against a calculation context."""

    def calculate(
        self, context: CalculationContext, structure: SalaryStructure
    ) -> PayrollResult:
        rules = [r for r in structure.rules if r.active]
        rules.sort(key=lambda r: r.sequence)
        if not rules:
            raise InvalidSalaryRuleError(
                f"Salary structure '{structure.code}' has no active rules."
            )

        # Seed every rule code in the structure to zero so that a formula
        # referencing a deactivated rule (e.g. GROSS still mentioning
        # TRANSPORT) evaluates it as 0 rather than failing the whole payrun.
        for structure_rule in structure.rules:
            context.computed.setdefault(structure_rule.code.lower(), ZERO)

        result = PayrollResult(warnings=list(context.warnings))
        running_gross = ZERO
        running_deductions = ZERO
        running_allowances = ZERO

        for rule in rules:
            line = self._evaluate_rule(rule, context, running_gross, running_deductions)
            result.lines.append(line)

            key = rule.code.lower()
            context.computed[key] = line.amount

            # Keep canonical aggregate variables available to later rules.
            if rule.category == RuleCategory.BASIC:
                result.basic = line.amount
                context.computed["basic"] = line.amount
            elif rule.category == RuleCategory.ALLOWANCE:
                running_allowances += line.amount
            elif rule.category == RuleCategory.GROSS:
                running_gross = line.amount
                context.computed["gross"] = line.amount
            elif rule.category in (RuleCategory.DEDUCTION, RuleCategory.CONTRIBUTION):
                running_deductions += line.amount
            elif rule.category == RuleCategory.NET:
                context.computed["net"] = line.amount

            if rule.category != RuleCategory.GROSS and rule.contributes_to_gross:
                if rule.category in (RuleCategory.BASIC, RuleCategory.ALLOWANCE):
                    running_gross += line.amount
                    context.computed["gross"] = running_gross

        result.total_allowances = money(running_allowances)
        result.total_deductions = money(running_deductions)

        gross_line = self._find(result.lines, RuleCategory.GROSS)
        result.gross = gross_line.amount if gross_line else money(running_gross)

        net_line = self._find(result.lines, RuleCategory.NET)
        result.net = (
            net_line.amount if net_line else money(result.gross - result.total_deductions)
        )

        result.context_summary = self._summarise(context)
        result.warnings = list(context.warnings)

        if result.net < ZERO:
            result.warnings.append(
                {
                    "code": "NEGATIVE_NET_SALARY",
                    "message": f"Net salary is negative ({result.net}).",
                }
            )
        if result.gross <= ZERO:
            result.warnings.append(
                {
                    "code": "ZERO_GROSS_SALARY",
                    "message": "Gross salary computed as zero or less.",
                }
            )
        return result

    # -- rule evaluation ---------------------------------------------------

    def _evaluate_rule(
        self,
        rule: SalaryRule,
        context: CalculationContext,
        running_gross: Decimal,
        running_deductions: Decimal,
    ) -> CalculatedLine:
        variables = context.variables()
        variables["gross"] = context.computed.get("gross", running_gross)
        variables["total_deductions"] = running_deductions

        base_amount: Decimal | None = None
        percentage: Decimal | None = None

        if rule.computation_type == ComputationType.FIXED:
            if rule.amount is None:
                raise InvalidSalaryRuleError(
                    f"Rule '{rule.code}' is FIXED but has no amount configured."
                )
            amount = Decimal(rule.amount)
            explanation = f"Fixed amount of {money(amount)}."

        elif rule.computation_type == ComputationType.PERCENTAGE:
            if rule.percentage is None:
                raise InvalidSalaryRuleError(
                    f"Rule '{rule.code}' is PERCENTAGE but has no percentage configured."
                )
            base_name = (rule.percentage_base or "basic").lower()
            if base_name not in variables:
                raise InvalidSalaryRuleError(
                    f"Rule '{rule.code}' references unknown base '{base_name}'.",
                    details={"available": sorted(variables)},
                )
            base_amount = Decimal(variables[base_name])
            percentage = Decimal(rule.percentage)
            amount = base_amount * percentage / Decimal(100)
            explanation = (
                f"{percentage}% of {base_name} ({money(base_amount)}) "
                f"= {money(amount)}."
            )

        elif rule.computation_type == ComputationType.FORMULA:
            if not rule.formula:
                raise InvalidSalaryRuleError(
                    f"Rule '{rule.code}' is FORMULA but has no formula configured."
                )
            amount = evaluate_formula(rule.formula, variables)
            explanation = f"Formula `{rule.formula}` evaluated to {money(amount)}."

        else:
            raise InvalidSalaryRuleError(
                f"Rule '{rule.code}' has unsupported computation type "
                f"'{rule.computation_type}'."
            )

        amount = money(amount)

        # Deductions and contributions are stored as positive magnitudes.
        if rule.category in (RuleCategory.DEDUCTION, RuleCategory.CONTRIBUTION):
            amount = abs(amount)

        return CalculatedLine(
            rule_id=str(rule.id),
            code=rule.code,
            name=rule.name,
            category=rule.category,
            sequence=rule.sequence,
            computation_type=rule.computation_type,
            base_amount=money(base_amount) if base_amount is not None else None,
            percentage=percentage,
            formula=rule.formula,
            amount=amount,
            explanation=explanation,
        )

    @staticmethod
    def _find(lines: list[CalculatedLine], category: str) -> CalculatedLine | None:
        for line in reversed(lines):
            if line.category == category:
                return line
        return None

    @staticmethod
    def _summarise(context: CalculationContext) -> dict[str, Any]:
        return {
            "employee": {
                "id": str(context.employee.id),
                "code": context.employee.employee_code,
                "name": context.employee.full_name,
                "department": context.employee.department,
                "job_position": context.employee.job_position,
            },
            "contract": {
                "id": str(context.contract.id),
                "number": context.contract.contract_number,
                "wage": str(context.contract.wage),
                "wage_type": context.contract.wage_type,
                "start_date": context.contract.start_date.isoformat(),
                "end_date": (
                    context.contract.end_date.isoformat()
                    if context.contract.end_date
                    else None
                ),
            },
            "period": {
                "start": context.period_start.isoformat(),
                "end": context.period_end.isoformat(),
            },
            "working_days": str(context.working_days),
            "worked_days": str(context.worked_days),
            "monthly_wage": str(context.monthly_wage),
            "attendance": {
                "present_days": str(context.attendance.present_days),
                "absent_days": str(context.attendance.absent_days),
                "attendance_hours": str(context.attendance.attendance_hours),
                "overtime_hours": str(context.attendance.overtime_hours),
                "records": context.attendance.records,
            },
            "leave": {
                "total_days": str(context.leave.total_leave_days),
                "paid_days": str(context.leave.paid_leave_days),
                "unpaid_days": str(context.leave.unpaid_leave_days),
                "by_type": {k: str(v) for k, v in context.leave.by_type.items()},
            },
        }
