"""Non-destructive payroll simulation.

Runs the same PayrollEngine as real payroll, against an in-memory-only
copy of the resolved contract/structure, so "what if we gave a raise" or
"what if we changed this rule" can be answered without writing a payslip,
touching a payrun, or mutating any persisted salary configuration.
"""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.engines.context import ContextBuilder
from app.engines.payroll import PayrollEngine
from app.models.hr import Contract
from app.models.payroll import SalaryRule, SalaryStructure
from app.services.contract_resolver import ContractResolver
from app.services.employee_service import EmployeeService


class SimulatorService:
    """Computes a baseline and a hypothetical payroll result side by side."""

    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id
        self.resolver = ContractResolver(db)
        self.context_builder = ContextBuilder(db)
        self.engine = PayrollEngine()

    def simulate(
        self,
        employee_id: uuid.UUID,
        period_start: date,
        period_end: date,
        *,
        override_wage: Decimal | None = None,
        override_structure_id: uuid.UUID | None = None,
        override_rule_amounts: dict[str, Decimal] | None = None,
    ) -> dict:
        employee = EmployeeService(self.db, self.organization_id).get(employee_id)
        contract = self.resolver.resolve(employee_id, period_start, period_end)

        structure = (
            self.db.get(SalaryStructure, contract.salary_structure_id)
            if contract.salary_structure_id
            else None
        )
        if structure is None:
            raise NotFoundError("The applicable contract has no salary structure assigned.")

        # Baseline: exactly what real payroll would produce today.
        baseline_ctx = self.context_builder.build(employee, contract, period_start, period_end)
        baseline_result = self.engine.calculate(baseline_ctx, structure)

        # Hypothetical: detached, in-memory-only copies. Never added to the
        # session and never flushed/committed, so nothing persists.
        sim_contract = self._detached_copy(contract)
        if override_wage is not None:
            sim_contract.wage = override_wage

        if override_structure_id is not None:
            sim_structure = self.db.get(SalaryStructure, override_structure_id)
            if sim_structure is None or sim_structure.organization_id != self.organization_id:
                raise NotFoundError("Override salary structure not found.")
        else:
            sim_structure = structure

        sim_structure = self._detached_structure_copy(sim_structure)
        if override_rule_amounts:
            for rule in sim_structure.rules:
                key = rule.code.upper()
                if key in override_rule_amounts:
                    rule.amount = override_rule_amounts[key]

        sim_ctx = self.context_builder.build(employee, sim_contract, period_start, period_end)
        sim_result = self.engine.calculate(sim_ctx, sim_structure)

        return {
            "employee_id": employee_id,
            "period_start": period_start,
            "period_end": period_end,
            "baseline": baseline_result.snapshot(),
            "simulated": sim_result.snapshot(),
            "delta": self._delta(baseline_result, sim_result),
            "warnings": sim_result.warnings,
        }

    # -- internals -------------------------------------------------------------

    @staticmethod
    def _delta(baseline, simulated) -> dict:
        return {
            "basic": str(simulated.basic - baseline.basic),
            "gross": str(simulated.gross - baseline.gross),
            "total_allowances": str(simulated.total_allowances - baseline.total_allowances),
            "total_deductions": str(simulated.total_deductions - baseline.total_deductions),
            "net": str(simulated.net - baseline.net),
        }

    def _detached_copy(self, contract: Contract) -> Contract:
        """A brand-new, never-session-attached clone.

        Deliberately does NOT use copy.copy()/make_transient() on the live
        ORM instance: those share the source object's InstanceState, so
        detaching the clone silently detaches the real, persistent contract
        from the session too. Instead we copy plain column values onto a
        fresh instance that is never added to any Session.
        """
        mapper = inspect(Contract).mapper
        values = {
            column.key: getattr(contract, column.key) for column in mapper.column_attrs
        }
        values["id"] = uuid.uuid4()
        return Contract(**values)

    def _detached_structure_copy(self, structure: SalaryStructure) -> SalaryStructure:
        structure_mapper = inspect(SalaryStructure).mapper
        structure_values = {
            column.key: getattr(structure, column.key)
            for column in structure_mapper.column_attrs
        }
        structure_values["id"] = uuid.uuid4()
        clone = SalaryStructure(**structure_values)

        rule_mapper = inspect(SalaryRule).mapper
        cloned_rules = []
        for rule in structure.rules:
            rule_values = {
                column.key: getattr(rule, column.key) for column in rule_mapper.column_attrs
            }
            rule_values["id"] = uuid.uuid4()
            rule_values["salary_structure_id"] = clone.id
            cloned_rules.append(SalaryRule(**rule_values))
        clone.rules = cloned_rules
        return clone
