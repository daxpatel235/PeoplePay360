/**
 * Tests for contract resolution.
 * Payable statuses, leavers, renewals, tie-breaks, concurrent contracts and overlap detection.
 */
import type { ContractStatus } from "@peoplepay360/shared";
import { describe, expect, it } from "vitest";
import {
  candidatesForPeriod,
  detectOverlaps,
  overlapDays,
  resolveContract,
  tryResolveContract,
  type ContractPeriod,
} from "./contracts.js";
import { ConcurrentContractsError, NoApplicableContractError } from "./errors.js";

let n = 0;
const contract = (
  startDate: string,
  endDate: string | null,
  status: ContractStatus = "ACTIVE",
): ContractPeriod => ({
  id: `c${++n}`,
  contractNumber: `CTR-${n}`,
  startDate,
  endDate,
  status,
});

const APRIL = ["2025-04-01", "2025-04-30"] as const;

describe("contract resolution", () => {
  it("picks the only covering contract", () => {
    const c = contract("2024-01-01", null);
    expect(resolveContract([c], ...APRIL, "e1")).toBe(c);
    expect(overlapDays(c, ...APRIL)).toBe(30);
  });

  it("ignores contracts in non-payable states or outside the period", () => {
    const draft = contract("2025-01-01", null, "DRAFT");
    const cancelled = contract("2025-01-01", null, "CANCELLED");
    const before = contract("2024-01-01", "2025-03-31", "EXPIRED");
    const after = contract("2025-05-01", null);
    expect(candidatesForPeriod([draft, cancelled, before, after], ...APRIL)).toEqual([]);
    expect(() => resolveContract([draft, before], ...APRIL, "e1")).toThrow(
      NoApplicableContractError,
    );
    expect(() => resolveContract([draft, before], ...APRIL, "e1")).toThrow(
      "No contract covers this payroll period.",
    );
  });

  it("pays a mid-month leaver from the TERMINATED contract", () => {
    const leaver = contract("2024-01-01", "2025-04-15", "TERMINATED");
    expect(resolveContract([leaver], ...APRIL, "e1")).toBe(leaver);
  });

  it("chooses the contract covering most of the period on a renewal", () => {
    const old = contract("2024-01-01", "2025-04-10", "EXPIRED");
    const renewed = contract("2025-04-11", null);
    expect(resolveContract([old, renewed], ...APRIL, "e1")).toBe(renewed);
  });

  it("breaks a tie with the later start (the newer terms)", () => {
    const old = contract("2024-01-01", "2025-04-15", "EXPIRED"); // 15 days
    const renewed = contract("2025-04-16", null); // 15 days
    expect(tryResolveContract([renewed, old], ...APRIL).contract).toBe(renewed);
  });

  it("refuses two ACTIVE contracts that run at the same time", () => {
    const a = contract("2024-01-01", null);
    const b = contract("2025-04-10", null);
    expect(() => resolveContract([a, b], ...APRIL, "e1")).toThrow(ConcurrentContractsError);
    expect(() => resolveContract([a, b], ...APRIL, "e1")).toThrow(
      `Multiple concurrent active contracts overlap this period: ${a.contractNumber}, ${b.contractNumber}`,
    );
  });

  it("allows back-to-back ACTIVE contracts that do not share a day", () => {
    const a = contract("2024-01-01", "2025-04-14");
    const b = contract("2025-04-15", null);
    expect(resolveContract([a, b], ...APRIL, "e1")).toBe(b);
  });

  it("explains an inverted period", () => {
    expect(tryResolveContract([], "2025-04-30", "2025-04-01").reason).toBe(
      "Period end is before period start.",
    );
  });
});

describe("overlap detection for validation", () => {
  it("finds overlapping ACTIVE pairs at any time", () => {
    const a = contract("2020-01-01", "2020-12-31");
    const b = contract("2020-06-01", "2021-01-01");
    const c = contract("2022-01-01", null);
    const d = contract("2023-01-01", null, "EXPIRED");
    expect(detectOverlaps([c, b, a, d])).toEqual([[a, b]]);
  });
});
