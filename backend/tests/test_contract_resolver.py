"""Period-aware contract resolution - a core business rule."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.core.exceptions import ConcurrentContractsError, NoApplicableContractError
from app.models.enums import ContractStatus, EmployeeType, WageType
from app.models.hr import Contract, Employee
from app.models.payroll import SalaryStructure
from app.services.contract_resolver import ContractResolver


def make_contract(
    db: Session,
    employee: Employee,
    structure: SalaryStructure,
    number: str,
    start: date,
    end: date | None,
    wage: str,
    status: ContractStatus = ContractStatus.ACTIVE,
) -> Contract:
    c = Contract(
        organization_id=employee.organization_id,
        employee_id=employee.id,
        contract_number=number,
        start_date=start,
        end_date=end,
        wage=Decimal(wage),
        wage_type=str(WageType.MONTHLY),
        employment_type=str(EmployeeType.FULL_TIME),
        salary_structure_id=structure.id,
        status=str(status),
    )
    db.add(c)
    db.commit()
    return c


def test_resolves_single_covering_contract(db, employee, contract):
    resolver = ContractResolver(db)
    resolved = resolver.resolve(employee.id, date(2025, 3, 1), date(2025, 3, 31))
    assert resolved.id == contract.id


def test_historical_period_resolves_to_historical_contract(db, employee, structure):
    """The whole point: a past payroll period must not use today's wage."""
    old = make_contract(
        db, employee, structure, "CTR-OLD",
        date(2024, 1, 1), date(2025, 6, 30), "40000",
        status=ContractStatus.EXPIRED,
    )
    new = make_contract(
        db, employee, structure, "CTR-NEW", date(2025, 7, 1), None, "60000"
    )
    resolver = ContractResolver(db)

    past = resolver.resolve(employee.id, date(2025, 3, 1), date(2025, 3, 31))
    assert past.id == old.id
    assert past.wage == Decimal("40000")

    current = resolver.resolve(employee.id, date(2025, 8, 1), date(2025, 8, 31))
    assert current.id == new.id
    assert current.wage == Decimal("60000")


def test_missing_contract_raises(db, employee):
    resolver = ContractResolver(db)
    with pytest.raises(NoApplicableContractError) as exc:
        resolver.resolve(employee.id, date(2030, 1, 1), date(2030, 1, 31))
    assert exc.value.code == "NO_APPLICABLE_CONTRACT"


def test_period_before_contract_start_raises(db, employee, structure):
    make_contract(db, employee, structure, "CTR-1", date(2025, 6, 1), None, "50000")
    resolver = ContractResolver(db)
    with pytest.raises(NoApplicableContractError):
        resolver.resolve(employee.id, date(2025, 1, 1), date(2025, 1, 31))


def test_concurrent_active_contracts_are_rejected(db, employee, structure):
    """Ambiguity must fail loudly, never silently pick one."""
    make_contract(db, employee, structure, "CTR-A", date(2025, 1, 1), None, "50000")
    make_contract(db, employee, structure, "CTR-B", date(2025, 3, 1), None, "70000")

    resolver = ContractResolver(db)
    with pytest.raises(ConcurrentContractsError) as exc:
        resolver.resolve(employee.id, date(2025, 4, 1), date(2025, 4, 30))
    assert exc.value.code == "CONCURRENT_CONTRACTS"


def test_sequential_contracts_are_not_treated_as_concurrent(db, employee, structure):
    """Back-to-back contracts are normal and must resolve, not error."""
    make_contract(
        db, employee, structure, "CTR-A", date(2025, 1, 1), date(2025, 5, 31),
        "50000", status=ContractStatus.EXPIRED,
    )
    make_contract(db, employee, structure, "CTR-B", date(2025, 6, 1), None, "70000")

    resolver = ContractResolver(db)
    resolved = resolver.resolve(employee.id, date(2025, 7, 1), date(2025, 7, 31))
    assert resolved.contract_number == "CTR-B"


def test_mid_period_switch_prefers_greater_overlap(db, employee, structure):
    make_contract(
        db, employee, structure, "CTR-A", date(2025, 1, 1), date(2025, 6, 5),
        "50000", status=ContractStatus.EXPIRED,
    )
    make_contract(db, employee, structure, "CTR-B", date(2025, 6, 6), None, "70000")

    resolver = ContractResolver(db)
    # June: 5 days on A, 25 on B -> B wins.
    resolved = resolver.resolve(employee.id, date(2025, 6, 1), date(2025, 6, 30))
    assert resolved.contract_number == "CTR-B"


def test_draft_contracts_are_not_payroll_eligible(db, employee, structure):
    make_contract(
        db, employee, structure, "CTR-DRAFT", date(2025, 1, 1), None, "50000",
        status=ContractStatus.DRAFT,
    )
    resolver = ContractResolver(db)
    with pytest.raises(NoApplicableContractError):
        resolver.resolve(employee.id, date(2025, 3, 1), date(2025, 3, 31))


def test_try_resolve_reports_reason_without_raising(db, employee):
    resolver = ContractResolver(db)
    result = resolver.try_resolve(employee.id, date(2030, 1, 1), date(2030, 1, 31))
    assert result.ok is False
    assert result.contract is None
    assert result.reason


def test_detect_overlaps_finds_concurrent_pairs(db, employee, structure):
    make_contract(db, employee, structure, "CTR-A", date(2025, 1, 1), None, "50000")
    make_contract(db, employee, structure, "CTR-B", date(2025, 3, 1), None, "70000")
    resolver = ContractResolver(db)
    assert len(resolver.detect_overlaps(employee.id)) == 1
