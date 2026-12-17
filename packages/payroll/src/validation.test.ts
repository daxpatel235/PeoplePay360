/**
 * Tests for payrun validation.
 * Blockers, errors and warnings for each kind of payslip problem.
 */
import { describe, expect, it } from "vitest";
import { validatePayrun, type PayslipToValidate } from "./validation.js";

const slip = (partial: Partial<PayslipToValidate> = {}): PayslipToValidate => ({
  id: "p1",
  employeeId: "e1",
  employeeName: "Asha Patel",
  employeeHasBankDetails: true,
  status: "COMPUTED",
  netSalaryPaise: 5_000_000,
  grossSalaryPaise: 6_000_000,
  contractId: "c1",
  warnings: [],
  hasOverlappingContracts: false,
  overlappingFinalizedReference: null,
  ...partial,
});

const codes = (report: ReturnType<typeof validatePayrun>) =>
  report.checks.map((c) => `${c.severity}:${c.code}`);

describe("payrun validation", () => {
  it("passes a clean payrun", () => {
    const report = validatePayrun([slip()]);
    expect(report).toEqual({ checks: [], errorCount: 0, warningCount: 0, canValidate: true });
  });

  it("blocks a payrun without live payslips", () => {
    const report = validatePayrun([slip({ status: "CANCELLED" })]);
    expect(codes(report)).toEqual(["BLOCKER:NO_PAYSLIPS"]);
    expect(report.canValidate).toBe(false);
  });

  it("reports each problem with its severity", () => {
    const report = validatePayrun([
      slip({
        netSalaryPaise: -12_345,
        grossSalaryPaise: 0,
        employeeHasBankDetails: false,
        hasOverlappingContracts: true,
        warnings: [
          { code: "MISSING_BANK_DETAILS", message: "repeated" },
          { code: "PARTIAL_PERIOD", message: "Employed for 11 of 22 days." },
        ],
      }),
    ]);
    expect(codes(report)).toEqual([
      "BLOCKER:NEGATIVE_NET_SALARY",
      "ERROR:ZERO_GROSS_SALARY",
      "BLOCKER:MISSING_BANK_DETAILS",
      "WARNING:PARTIAL_PERIOD",
      "ERROR:CONCURRENT_CONTRACTS",
    ]);
    expect(report.checks[0]!.message).toBe(
      "Asha Patel's payslip has a negative net salary (-123.45).",
    );
    expect(report.checks[3]!.message).toBe("Asha Patel: Employed for 11 of 22 days.");
    expect(report).toMatchObject({ errorCount: 4, warningCount: 1, canValidate: false });
  });

  it("lets warnings through", () => {
    const report = validatePayrun([
      slip({ warnings: [{ code: "NO_ATTENDANCE_RECORDS", message: "x" }] }),
    ]);
    expect(report.canValidate).toBe(true);
    expect(report.warningCount).toBe(1);
  });

  it("blocks duplicates and overlapping finalised payslips", () => {
    const report = validatePayrun([
      slip(),
      slip({ id: "p2" }),
      slip({
        id: "p3",
        employeeId: "e2",
        employeeName: null,
        overlappingFinalizedReference: "PS-202504-EMP-2",
      }),
    ]);
    expect(codes(report)).toEqual([
      "BLOCKER:DUPLICATE_EMPLOYEE_IN_PAYRUN",
      "BLOCKER:OVERLAPPING_FINALIZED_PAYSLIP",
    ]);
    expect(report.checks[1]!.message).toBe(
      "e2 already has a finalized payslip (PS-202504-EMP-2) covering an overlapping period.",
    );
  });

  it("ignores cancelled payslips", () => {
    expect(
      validatePayrun([slip(), slip({ id: "p2", status: "CANCELLED", netSalaryPaise: -1 })])
        .canValidate,
    ).toBe(true);
  });
});
