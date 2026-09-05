"""Payslip generation from the deterministic payroll engine."""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import utcnow
from app.core.exceptions import (
    DuplicatePayslipError,
    MissingSalaryStructureError,
    NotFoundError,
)
from app.core.tenancy import scoped
from app.engines.context import ContextBuilder
from app.engines.payroll import PayrollEngine, PayrollResult
from app.models.enums import PayslipStatus, RuleCategory
from app.models.hr import Contract, Employee
from app.models.payroll import Payrun, Payslip, PayslipLine, SalaryStructure
from app.services.contract_resolver import ContractResolver


class PayslipService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id
        self.resolver = ContractResolver(db)
        self.context_builder = ContextBuilder(db)
        self.engine = PayrollEngine()

    # -- calculation -------------------------------------------------------

    def calculate(
        self,
        employee: Employee,
        period_start: date,
        period_end: date,
        *,
        structure: SalaryStructure | None = None,
        contract: Contract | None = None,
    ) -> tuple[PayrollResult, Contract, SalaryStructure]:
        """Run the engine without persisting anything.

        Shared by payrun compute and the (non-destructive) simulator.
        """
        resolved_contract = contract or self.resolver.resolve(
            employee.id, period_start, period_end
        )
        resolved_structure = structure or self._structure_for(resolved_contract)

        context = self.context_builder.build(
            employee, resolved_contract, period_start, period_end
        )
        result = self.engine.calculate(context, resolved_structure)
        return result, resolved_contract, resolved_structure

    def _structure_for(self, contract: Contract) -> SalaryStructure:
        if contract.salary_structure_id:
            structure = self.db.get(SalaryStructure, contract.salary_structure_id)
            if structure is not None:
                return structure
        raise MissingSalaryStructureError(
            "The contract has no salary structure assigned.",
            details={"contract_number": contract.contract_number},
        )

    # -- persistence -------------------------------------------------------

    def find_existing(
        self, employee_id: uuid.UUID, period_start: date, period_end: date
    ) -> Payslip | None:
        stmt = (
            select(Payslip)
            .where(Payslip.employee_id == employee_id)
            .where(Payslip.period_start == period_start)
            .where(Payslip.period_end == period_end)
        )
        return self.db.execute(stmt).scalars().first()

    def generate(
        self,
        employee: Employee,
        period_start: date,
        period_end: date,
        *,
        payrun: Payrun | None = None,
        structure: SalaryStructure | None = None,
        replace_draft: bool = True,
    ) -> Payslip:
        """Create or refresh a draft payslip. Finalized slips are never touched."""
        existing = self.find_existing(employee.id, period_start, period_end)
        if existing is not None:
            if existing.status in (PayslipStatus.VALIDATED, PayslipStatus.PAID):
                raise DuplicatePayslipError(
                    "A finalized payslip already exists for this employee and period.",
                    details={
                        "payslip_reference": existing.reference,
                        "status": existing.status,
                    },
                )
            if not replace_draft:
                raise DuplicatePayslipError(
                    "A payslip already exists for this employee and period.",
                    details={"payslip_reference": existing.reference},
                )
            # Recomputing a draft: clear old lines so they are not duplicated.
            existing.lines.clear()
            self.db.flush()

        result, contract, resolved_structure = self.calculate(
            employee, period_start, period_end, structure=structure
        )

        payslip = existing or Payslip(
            organization_id=employee.organization_id,
            reference=self._next_reference(employee, period_end),
            employee_id=employee.id,
            period_start=period_start,
            period_end=period_end,
        )

        payslip.payrun_id = payrun.id if payrun else payslip.payrun_id
        payslip.contract_id = contract.id
        payslip.salary_structure_id = resolved_structure.id
        payslip.status = PayslipStatus.COMPUTED

        ctx_summary = result.context_summary
        payslip.working_days = Decimal(ctx_summary["working_days"])
        payslip.worked_days = Decimal(ctx_summary["worked_days"])
        payslip.leave_days = Decimal(ctx_summary["leave"]["total_days"])
        payslip.unpaid_leave_days = Decimal(ctx_summary["leave"]["unpaid_days"])
        payslip.overtime_hours = Decimal(ctx_summary["attendance"]["overtime_hours"])

        payslip.basic_salary = result.basic
        payslip.gross_salary = result.gross
        payslip.total_allowances = result.total_allowances
        payslip.total_deductions = result.total_deductions
        payslip.net_salary = result.net

        payslip.calculation_snapshot = result.snapshot()
        payslip.warnings = result.warnings

        for line in result.lines:
            payslip.lines.append(
                PayslipLine(
                    salary_rule_id=uuid.UUID(line.rule_id) if line.rule_id else None,
                    rule_name_snapshot=line.name,
                    rule_code_snapshot=line.code,
                    category=line.category,
                    sequence=line.sequence,
                    base_amount=line.base_amount,
                    percentage=line.percentage,
                    amount=line.amount,
                    computation_type_snapshot=line.computation_type,
                    formula_snapshot=line.formula,
                    explanation=line.explanation,
                )
            )

        if existing is None:
            self.db.add(payslip)
        self.db.flush()
        return payslip

    def get(self, payslip_id: uuid.UUID) -> Payslip:
        payslip = self.db.get(Payslip, payslip_id)
        if payslip is None or payslip.organization_id != self.organization_id:
            raise NotFoundError("Payslip not found.")
        return payslip

    def list(
        self,
        *,
        page: int = 1,
        page_size: int = 25,
        employee_id: uuid.UUID | None = None,
        payrun_id: uuid.UUID | None = None,
        status: str | None = None,
        period_start: date | None = None,
        period_end: date | None = None,
    ) -> tuple[list[Payslip], int]:
        """The dedicated Payslips list view, independent of any one payrun."""
        from sqlalchemy import func

        stmt = scoped(select(Payslip), Payslip, self.organization_id)
        if employee_id:
            stmt = stmt.where(Payslip.employee_id == employee_id)
        if payrun_id:
            stmt = stmt.where(Payslip.payrun_id == payrun_id)
        if status:
            stmt = stmt.where(Payslip.status == status)
        if period_start:
            stmt = stmt.where(Payslip.period_start >= period_start)
        if period_end:
            stmt = stmt.where(Payslip.period_end <= period_end)

        total = self.db.execute(
            select(func.count()).select_from(stmt.subquery())
        ).scalar_one()
        stmt = (
            stmt.order_by(Payslip.period_start.desc(), Payslip.reference)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        return list(self.db.execute(stmt).scalars().all()), total

    def explain(self, payslip: Payslip) -> dict:
        """Structured answer to 'why did this employee receive this salary?'."""
        lines = sorted(payslip.lines, key=lambda line: line.sequence)
        return {
            "payslip_reference": payslip.reference,
            "employee": {
                "id": str(payslip.employee_id),
                "name": payslip.employee.full_name if payslip.employee else None,
            },
            "period": {
                "start": payslip.period_start.isoformat(),
                "end": payslip.period_end.isoformat(),
            },
            "worked_days": str(payslip.worked_days),
            "working_days": str(payslip.working_days),
            "lines": [
                {
                    "sequence": line.sequence,
                    "code": line.rule_code_snapshot,
                    "name": line.rule_name_snapshot,
                    "category": line.category,
                    "computation_type": line.computation_type_snapshot,
                    "base_amount": (
                        str(line.base_amount) if line.base_amount is not None else None
                    ),
                    "percentage": (
                        str(line.percentage) if line.percentage is not None else None
                    ),
                    "formula": line.formula_snapshot,
                    "amount": str(line.amount),
                    "explanation": line.explanation,
                }
                for line in lines
            ],
            "totals": {
                "basic": str(payslip.basic_salary),
                "gross": str(payslip.gross_salary),
                "allowances": str(payslip.total_allowances),
                "deductions": str(payslip.total_deductions),
                "net": str(payslip.net_salary),
            },
            "warnings": payslip.warnings or [],
            "snapshot_available": payslip.calculation_snapshot is not None,
        }

    def _next_reference(self, employee: Employee, period_end: date) -> str:
        return f"PS-{period_end.strftime('%Y%m')}-{employee.employee_code}"
