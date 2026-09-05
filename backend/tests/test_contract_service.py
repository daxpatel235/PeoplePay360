"""Contract CRUD, and the concurrent-active-contract guard payroll depends on."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError, ValidationError
from app.models.auth import Organization
from app.models.enums import ContractStatus, WageType
from app.models.hr import Contract, Employee
from app.models.payroll import SalaryStructure
from app.services.contract_service import ContractService


def _payload(employee: Employee, structure: SalaryStructure, **overrides) -> dict:
    data = {
        "employee_id": employee.id,
        "start_date": date(2025, 1, 1),
        "end_date": None,
        "wage": Decimal("60000"),
        "wage_type": str(WageType.MONTHLY),
        "salary_structure_id": structure.id,
        "status": str(ContractStatus.ACTIVE),
    }
    data.update(overrides)
    return data


def test_contract_number_is_generated_when_omitted(
    db: Session, org: Organization, employee: Employee, structure: SalaryStructure
):
    created = ContractService(db, org.id).create(_payload(employee, structure))
    assert created.contract_number.startswith("CTR-")


def test_second_active_contract_overlapping_is_rejected(
    db: Session,
    org: Organization,
    employee: Employee,
    structure: SalaryStructure,
    contract: Contract,
):
    """`contract` fixture is ACTIVE from 2024-01-01 with no end date, so any
    later active contract overlaps it - payroll could not decide between them."""
    with pytest.raises(ConflictError) as exc:
        ContractService(db, org.id).create(_payload(employee, structure))

    assert exc.value.code == "CONCURRENT_ACTIVE_CONTRACTS"
    assert "conflicting_contract_number" in exc.value.details


def test_sequential_contracts_are_allowed(
    db: Session, org: Organization, employee: Employee, structure: SalaryStructure
):
    service = ContractService(db, org.id)
    service.create(
        _payload(employee, structure, start_date=date(2024, 1, 1), end_date=date(2024, 12, 31))
    )
    # Starts the day after the first ends - no overlap, so this is fine.
    second = service.create(
        _payload(employee, structure, start_date=date(2025, 1, 1))
    )
    assert second.start_date == date(2025, 1, 1)


def test_draft_contract_does_not_trigger_the_overlap_guard(
    db: Session,
    org: Organization,
    employee: Employee,
    structure: SalaryStructure,
    contract: Contract,
):
    """Only ACTIVE contracts make payroll ambiguous; a draft may be prepared
    alongside a running one."""
    draft = ContractService(db, org.id).create(
        _payload(employee, structure, status=str(ContractStatus.DRAFT))
    )
    assert draft.status == ContractStatus.DRAFT


def test_activating_a_draft_into_an_overlap_is_rejected(
    db: Session,
    org: Organization,
    employee: Employee,
    structure: SalaryStructure,
    contract: Contract,
):
    service = ContractService(db, org.id)
    draft = service.create(_payload(employee, structure, status=str(ContractStatus.DRAFT)))

    with pytest.raises(ConflictError):
        service.update(draft, {"status": str(ContractStatus.ACTIVE)})


def test_end_before_start_is_rejected(
    db: Session, org: Organization, employee: Employee, structure: SalaryStructure
):
    with pytest.raises(ValidationError):
        ContractService(db, org.id).create(
            _payload(
                employee, structure,
                start_date=date(2025, 6, 1), end_date=date(2025, 1, 1),
            )
        )


def test_cross_tenant_salary_structure_is_rejected(
    db: Session, org: Organization, employee: Employee, structure: SalaryStructure
):
    other = Organization(name="Other", slug="other-co", is_active=True)
    db.add(other)
    db.commit()
    foreign = SalaryStructure(
        organization_id=other.id, name="Theirs", code="THEIRS", active=True
    )
    db.add(foreign)
    db.commit()

    with pytest.raises(NotFoundError):
        ContractService(db, org.id).create(
            _payload(employee, structure, salary_structure_id=foreign.id)
        )


def test_list_filters_by_employee_and_active_date(
    db: Session, org: Organization, employee: Employee, contract: Contract
):
    service = ContractService(db, org.id)

    items, total = service.list(employee_id=employee.id)
    assert total == 1

    # The fixture contract runs from 2024-01-01 with no end date.
    _, covering = service.list(active_on=date(2024, 6, 1))
    assert covering == 1
    _, before = service.list(active_on=date(2023, 1, 1))
    assert before == 0
