"""Salary structure/rule configuration: validation on save, ordering, and
the guards that keep payroll history readable."""

from __future__ import annotations

from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, InvalidSalaryRuleError
from app.models.auth import Organization
from app.models.enums import ComputationType, RuleCategory
from app.models.payroll import Payrun, SalaryStructure
from app.services.salary_structure_service import SalaryStructureService


def _rule(**overrides) -> dict:
    data = {
        "name": "Bonus",
        "code": "BONUS",
        "category": str(RuleCategory.ALLOWANCE),
        "sequence": 25,
        "computation_type": str(ComputationType.FIXED),
        "amount": Decimal("5000"),
        "active": True,
    }
    data.update(overrides)
    return data


def test_create_structure_with_inline_rules(db: Session, org: Organization):
    structure = SalaryStructureService(db, org.id).create(
        {
            "name": "Contractor",
            "code": "contractor",
            "currency": "INR",
            "active": True,
            "rules": [_rule()],
        }
    )
    assert structure.code == "CONTRACTOR"  # normalised
    assert structure.rule_count == 1


def test_duplicate_structure_code_rejected(db: Session, org: Organization, structure):
    with pytest.raises(ConflictError):
        SalaryStructureService(db, org.id).create(
            {"name": "Another", "code": "regular", "active": True}
        )


def test_fixed_rule_without_amount_rejected(db: Session, org: Organization, structure):
    service = SalaryStructureService(db, org.id)
    with pytest.raises(InvalidSalaryRuleError):
        service.add_rule(structure, _rule(amount=None))


def test_percentage_rule_needs_a_base(db: Session, org: Organization, structure):
    service = SalaryStructureService(db, org.id)
    with pytest.raises(InvalidSalaryRuleError):
        service.add_rule(
            structure,
            _rule(
                code="PCT",
                computation_type=str(ComputationType.PERCENTAGE),
                amount=None,
                percentage=Decimal("10"),
                percentage_base=None,
            ),
        )


def test_invalid_formula_rejected_at_save_time(db: Session, org: Organization, structure):
    """A bad formula must fail here, not halfway through computing a pay run."""
    service = SalaryStructureService(db, org.id)
    with pytest.raises(InvalidSalaryRuleError):
        service.add_rule(
            structure,
            _rule(
                code="BAD",
                computation_type=str(ComputationType.FORMULA),
                amount=None,
                formula="basic * (",
            ),
        )


def test_unsafe_formula_rejected(db: Session, org: Organization, structure):
    service = SalaryStructureService(db, org.id)
    with pytest.raises(InvalidSalaryRuleError):
        service.add_rule(
            structure,
            _rule(
                code="EVIL",
                computation_type=str(ComputationType.FORMULA),
                amount=None,
                formula="__import__('os').system('echo hi')",
            ),
        )


def test_valid_formula_accepted(db: Session, org: Organization, structure):
    rule = SalaryStructureService(db, org.id).add_rule(
        structure,
        _rule(
            code="OT",
            computation_type=str(ComputationType.FORMULA),
            amount=None,
            formula="max(overtime_hours * 250, 0)",
        ),
    )
    assert rule.formula == "max(overtime_hours * 250, 0)"


def test_duplicate_rule_code_within_structure_rejected(
    db: Session, org: Organization, structure
):
    service = SalaryStructureService(db, org.id)
    with pytest.raises(ConflictError):
        service.add_rule(structure, _rule(code="BASIC"))


def test_reorder_rules(db: Session, org: Organization, structure):
    service = SalaryStructureService(db, org.id)
    rules = {r.code: r for r in structure.rules}

    reordered = service.reorder_rules(
        structure, {rules["HRA"].id: 15, rules["TRANSPORT"].id: 35}
    )
    by_code = {r.code: r.sequence for r in reordered}
    assert by_code["HRA"] == 15
    assert by_code["TRANSPORT"] == 35


def test_structure_used_by_a_payrun_cannot_be_archived(
    db: Session, org: Organization, structure: SalaryStructure
):
    from datetime import date

    db.add(
        Payrun(
            organization_id=org.id,
            name="March",
            reference="PR-202503-001",
            salary_structure_id=structure.id,
            period_start=date(2025, 3, 1),
            period_end=date(2025, 3, 31),
        )
    )
    db.commit()

    service = SalaryStructureService(db, org.id)
    with pytest.raises(ConflictError) as exc:
        service.archive(structure)
    assert exc.value.code == "STRUCTURE_IN_USE"

    # Deactivation is the always-available alternative: it stops the
    # structure being chosen for new payruns while the payrun that used it
    # stays explicable against it.
    service.set_active(structure, False)
    db.commit()
    assert structure.active is False
    assert structure.is_archived is False
