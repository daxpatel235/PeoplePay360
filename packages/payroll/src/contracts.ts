/**
 * Period-aware contract resolution (old `services/contract_resolver.py`).
 * Payable statuses, joiners and leavers, renewals and tie-breaks; truly overlapping contracts fail.
 *
 * Payroll never assumes "the current contract": the one that applies is derived from the history.
 */
import type { ContractStatus } from "@peoplepay360/shared";
import { daysInclusive, maxDate, minDate, type IsoDate } from "./dates.js";
import { ConcurrentContractsError, NoApplicableContractError } from "./errors.js";

export interface ContractPeriod {
  id: string;
  contractNumber: string;
  startDate: IsoDate;
  /** `null` = open-ended. */
  endDate: IsoDate | null;
  status: ContractStatus;
}

/**
 * Contracts in these states can be paid. TERMINATED is included because a terminated contract
 * still covers the days up to its end date (a mid-month leaver must get their final pay).
 */
export const PAYROLL_ELIGIBLE_CONTRACT_STATUSES: ReadonlySet<ContractStatus> = new Set([
  "ACTIVE",
  "EXPIRED",
  "TERMINATED",
]);

export interface ContractResolution<C extends ContractPeriod> {
  contract: C | null;
  overlapDays: number;
  candidates: C[];
  reason: string | null;
}

/** Days of the period the contract covers (inclusive; 0 if none). */
export function overlapDays(contract: ContractPeriod, start: IsoDate, end: IsoDate): number {
  return daysInclusive(maxDate(contract.startDate, start), minDate(contract.endDate ?? end, end));
}

/** Payroll-eligible contracts that touch the period, oldest start first (stable). */
export function candidatesForPeriod<C extends ContractPeriod>(
  contracts: readonly C[],
  start: IsoDate,
  end: IsoDate,
): C[] {
  return contracts
    .map((contract, index) => ({ contract, index }))
    .filter(
      ({ contract: c }) =>
        c.startDate <= end &&
        (c.endDate === null || c.endDate >= start) &&
        PAYROLL_ELIGIBLE_CONTRACT_STATUSES.has(c.status),
    )
    .sort((a, b) =>
      a.contract.startDate < b.contract.startDate
        ? -1
        : a.contract.startDate > b.contract.startDate
          ? 1
          : a.index - b.index,
    )
    .map(({ contract }) => contract);
}

/** True when any two contracts share at least one day. */
export function hasTrueOverlap(contracts: readonly ContractPeriod[]): boolean {
  const ordered = [...contracts].sort((a, b) =>
    a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0,
  );
  for (let i = 0; i + 1 < ordered.length; i++) {
    const earlierEnd = ordered[i]!.endDate;
    if (earlierEnd === null || earlierEnd >= ordered[i + 1]!.startDate) return true;
  }
  return false;
}

/** Non-throwing resolution, for eligibility screens that show the reason. */
export function tryResolveContract<C extends ContractPeriod>(
  contracts: readonly C[],
  start: IsoDate,
  end: IsoDate,
): ContractResolution<C> {
  if (end < start) {
    return {
      contract: null,
      overlapDays: 0,
      candidates: [],
      reason: "Period end is before period start.",
    };
  }
  const candidates = candidatesForPeriod(contracts, start, end);
  if (candidates.length === 0) {
    return {
      contract: null,
      overlapDays: 0,
      candidates: [],
      reason: "No contract covers this payroll period.",
    };
  }
  if (candidates.length === 1) {
    const only = candidates[0]!;
    return { contract: only, overlapDays: overlapDays(only, start, end), candidates, reason: null };
  }

  // Several contracts touch the period: fine when sequential, ambiguous when two ACTIVE ones overlap.
  const active = candidates.filter((c) => c.status === "ACTIVE");
  if (active.length > 1 && hasTrueOverlap(active)) {
    return {
      contract: null,
      overlapDays: 0,
      candidates,
      reason:
        "Multiple concurrent active contracts overlap this period: " +
        active.map((c) => c.contractNumber).join(", "),
    };
  }

  // Sequential: the one covering most of the period wins; ties go to the later start (newer terms).
  // Like Python's max(), the first of equal keys wins.
  let best = candidates[0]!;
  let bestDays = overlapDays(best, start, end);
  for (const candidate of candidates.slice(1)) {
    const days = overlapDays(candidate, start, end);
    if (days > bestDays || (days === bestDays && candidate.startDate > best.startDate)) {
      best = candidate;
      bestDays = days;
    }
  }
  return { contract: best, overlapDays: bestDays, candidates, reason: null };
}

/** Strict resolution used by payroll. Throws NO_APPLICABLE_CONTRACT or CONCURRENT_CONTRACTS. */
export function resolveContract<C extends ContractPeriod>(
  contracts: readonly C[],
  start: IsoDate,
  end: IsoDate,
  employeeId: string,
): C {
  const resolution = tryResolveContract(contracts, start, end);
  if (resolution.contract) return resolution.contract;
  const reason = resolution.reason ?? "No applicable contract.";
  if (resolution.candidates.length > 1) {
    throw new ConcurrentContractsError(reason, {
      employeeId,
      periodStart: start,
      periodEnd: end,
      contracts: resolution.candidates.map((c) => c.contractNumber),
    });
  }
  throw new NoApplicableContractError(reason, { employeeId, periodStart: start, periodEnd: end });
}

/** Every pair of ACTIVE contracts that overlap (any time). Used by payrun validation. */
export function detectOverlaps<C extends ContractPeriod>(contracts: readonly C[]): [C, C][] {
  const active = contracts
    .filter((c) => c.status === "ACTIVE")
    .map((contract, index) => ({ contract, index }))
    .sort((a, b) =>
      a.contract.startDate < b.contract.startDate
        ? -1
        : a.contract.startDate > b.contract.startDate
          ? 1
          : a.index - b.index,
    )
    .map(({ contract }) => contract);
  const pairs: [C, C][] = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]!;
      const b = active[j]!;
      if (a.endDate === null || a.endDate >= b.startDate) pairs.push([a, b]);
    }
  }
  return pairs;
}
