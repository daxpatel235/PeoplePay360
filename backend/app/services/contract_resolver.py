"""Period-aware contract resolution.

Payroll must never assume "the employee's current contract". For a given
payroll period the applicable contract has to be derived from the contract
history, and genuinely ambiguous situations must fail loudly rather than
silently picking one.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import (
    ConcurrentContractsError,
    NoApplicableContractError,
)
from app.models.enums import ContractStatus
from app.models.hr import Contract

# Contracts in these states are candidates for payroll.
PAYROLL_ELIGIBLE_STATUSES = {ContractStatus.ACTIVE, ContractStatus.EXPIRED}


@dataclass(frozen=True)
class ContractResolution:
    """Outcome of resolving a contract for a period."""

    contract: Contract | None
    overlap_days: int
    candidates: list[Contract]
    reason: str | None = None

    @property
    def ok(self) -> bool:
        return self.contract is not None


def _overlap_days(contract: Contract, period_start: date, period_end: date) -> int:
    start = max(contract.start_date, period_start)
    end = min(contract.end_date or period_end, period_end)
    return max((end - start).days + 1, 0)


class ContractResolver:
    """Resolves which contract governs an employee for a payroll period."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def candidates_for_period(
        self, employee_id: uuid.UUID, period_start: date, period_end: date
    ) -> list[Contract]:
        """Contracts overlapping the period, in payroll-eligible states."""
        stmt = (
            select(Contract)
            .where(Contract.employee_id == employee_id)
            .where(Contract.start_date <= period_end)
            .where(
                (Contract.end_date.is_(None)) | (Contract.end_date >= period_start)
            )
            .order_by(Contract.start_date)
        )
        contracts = list(self.db.execute(stmt).scalars().all())
        return [c for c in contracts if c.status in PAYROLL_ELIGIBLE_STATUSES]

    def try_resolve(
        self, employee_id: uuid.UUID, period_start: date, period_end: date
    ) -> ContractResolution:
        """Non-raising resolution, for eligibility checks that report reasons."""
        if period_end < period_start:
            return ContractResolution(
                None, 0, [], reason="Period end is before period start."
            )

        candidates = self.candidates_for_period(employee_id, period_start, period_end)

        if not candidates:
            return ContractResolution(
                None, 0, [], reason="No contract covers this payroll period."
            )

        if len(candidates) == 1:
            only = candidates[0]
            return ContractResolution(
                only, _overlap_days(only, period_start, period_end), candidates
            )

        # Several contracts touch the period. That is legitimate when they are
        # sequential (one ends, the next begins); it is ambiguous when two
        # ACTIVE contracts genuinely run concurrently.
        active = [c for c in candidates if c.status == ContractStatus.ACTIVE]
        if len(active) > 1 and self._has_true_overlap(active):
            return ContractResolution(
                None,
                0,
                candidates,
                reason=(
                    "Multiple concurrent active contracts overlap this period: "
                    + ", ".join(c.contract_number for c in active)
                ),
            )

        # Sequential contracts: the one covering the most of the period wins,
        # tie-broken by the later start date (the more recent terms).
        best = max(
            candidates,
            key=lambda c: (_overlap_days(c, period_start, period_end), c.start_date),
        )
        return ContractResolution(
            best, _overlap_days(best, period_start, period_end), candidates
        )

    def resolve(
        self, employee_id: uuid.UUID, period_start: date, period_end: date
    ) -> Contract:
        """Strict resolution used by the payroll engine.

        Raises NoApplicableContractError / ConcurrentContractsError.
        """
        resolution = self.try_resolve(employee_id, period_start, period_end)
        if resolution.contract is not None:
            return resolution.contract

        reason = resolution.reason or "No applicable contract."
        if "concurrent" in reason.lower():
            raise ConcurrentContractsError(
                reason,
                details={
                    "employee_id": str(employee_id),
                    "period_start": period_start.isoformat(),
                    "period_end": period_end.isoformat(),
                    "contracts": [c.contract_number for c in resolution.candidates],
                },
            )
        raise NoApplicableContractError(
            reason,
            details={
                "employee_id": str(employee_id),
                "period_start": period_start.isoformat(),
                "period_end": period_end.isoformat(),
            },
        )

    @staticmethod
    def _has_true_overlap(contracts: list[Contract]) -> bool:
        """True when any two contracts share at least one day."""
        ordered = sorted(contracts, key=lambda c: c.start_date)
        for earlier, later in zip(ordered, ordered[1:]):
            earlier_end = earlier.end_date
            if earlier_end is None or earlier_end >= later.start_date:
                return True
        return False

    def detect_overlaps(self, employee_id: uuid.UUID) -> list[tuple[Contract, Contract]]:
        """All overlapping ACTIVE contract pairs - used by payroll validation."""
        stmt = (
            select(Contract)
            .where(Contract.employee_id == employee_id)
            .where(Contract.status == ContractStatus.ACTIVE)
            .order_by(Contract.start_date)
        )
        contracts = list(self.db.execute(stmt).scalars().all())
        overlaps: list[tuple[Contract, Contract]] = []
        for i, a in enumerate(contracts):
            for b in contracts[i + 1 :]:
                a_end = a.end_date
                if a_end is None or a_end >= b.start_date:
                    overlaps.append((a, b))
        return overlaps
