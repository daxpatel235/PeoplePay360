/**
 * Engine behaviour, ported from the old `tests/test_payroll_engine.py` with the same fixture.
 * BASIC -> HRA -> TRANSPORT -> GROSS -> PF -> NET on Rs 50,000 a month, April 2025 (22 working
 * days).
 */
import { describe, expect, it } from "vitest";
import {
  buildContext,
  type AttendanceInput,
  type ContextInput,
  type LeaveInput,
} from "./context.js";
import { calculatePayroll, type SalaryRuleInput, type SalaryStructureInput } from "./engine.js";
import { FormulaError, InvalidSalaryRuleError } from "./errors.js";
import { computePayslip } from "./payslip.js";
import type { Schedule } from "./schedule.js";

const STANDARD: Schedule = {
  weeklyHoursX100: 4000,
  days: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    isWorkingDay: weekday < 5,
    startTime: weekday < 5 ? "09:30:00" : null,
    endTime: weekday < 5 ? "18:30:00" : null,
    breakMinutes: weekday < 5 ? 60 : 0,
  })),
};

function rule(
  partial: Partial<SalaryRuleInput> & Pick<SalaryRuleInput, "code" | "category" | "sequence">,
): SalaryRuleInput {
  return {
    id: partial.code,
    name: partial.code,
    computationType: "FIXED",
    amountPaise: null,
    percentageMilli: null,
    percentageBase: null,
    formula: null,
    active: true,
    isArchived: false,
    contributesToGross: partial.category === "BASIC" || partial.category === "ALLOWANCE",
    ...partial,
  };
}

const structure = (
  extra: SalaryRuleInput[] = [],
  change?: (r: SalaryRuleInput) => SalaryRuleInput,
): SalaryStructureInput => ({
  code: "REGULAR",
  rules: [
    rule({
      code: "BASIC",
      category: "BASIC",
      sequence: 10,
      computationType: "FORMULA",
      formula: "monthly_wage * (worked_days / working_days)",
    }),
    rule({
      code: "HRA",
      category: "ALLOWANCE",
      sequence: 20,
      computationType: "PERCENTAGE",
      percentageMilli: 40_000,
      percentageBase: "basic",
    }),
    rule({ code: "TRANSPORT", category: "ALLOWANCE", sequence: 30, amountPaise: 300_000 }),
    rule({
      code: "GROSS",
      category: "GROSS",
      sequence: 40,
      computationType: "FORMULA",
      formula: "basic + hra + transport",
    }),
    rule({
      code: "PF",
      category: "DEDUCTION",
      sequence: 50,
      computationType: "FORMULA",
      formula: "min(basic * 0.12, 1800)",
    }),
    rule({
      code: "NET",
      category: "NET",
      sequence: 60,
      computationType: "FORMULA",
      formula: "gross - pf",
    }),
    ...extra,
  ].map(change ?? ((r) => r)),
});

function input(overrides: Partial<ContextInput> = {}): ContextInput {
  const contract = {
    id: "c1",
    contractNumber: "CTR-0001",
    startDate: "2024-01-01",
    endDate: null,
    status: "ACTIVE" as const,
    wagePaise: 5_000_000,
    wageType: "MONTHLY" as const,
  };
  return {
    employee: {
      id: "e1",
      employeeCode: "EMP-0001",
      fullName: "Test Employee",
      department: "Engineering",
      jobPosition: "Engineer",
      hireDate: "2024-01-01",
      terminationDate: null,
      hasBankDetails: true,
    },
    contract,
    contracts: [contract],
    schedule: STANDARD,
    periodStart: "2025-04-01",
    periodEnd: "2025-04-30",
    attendance: [],
    leave: [],
    ...overrides,
  };
}

const leave = (partial: Partial<LeaveInput>): LeaveInput => ({
  startDate: "2025-04-07",
  endDate: "2025-04-11",
  durationX100: 500,
  status: "APPROVED",
  typeCode: "UNPAID",
  unit: "DAYS",
  isPaid: false,
  ...partial,
});

const present = (date: string, partial: Partial<AttendanceInput> = {}): AttendanceInput => ({
  date,
  status: "PRESENT",
  checkIn: "09:30:00",
  checkOut: "18:30:00",
  workedHoursX100: 800,
  overtimeHoursX100: 0,
  isArchived: false,
  ...partial,
});

const line = (slip: ReturnType<typeof computePayslip>, code: string) =>
  slip.lines.find((l) => l.code === code)!;

describe("payroll engine", () => {
  it("pays the full wage when no attendance is recorded, and flags it", () => {
    const slip = computePayslip(input(), structure());
    expect(slip.basicSalaryPaise).toBe(5_000_000);
    expect(slip.grossSalaryPaise).toBe(5_000_000 + 2_000_000 + 300_000);
    expect(slip.netSalaryPaise).toBe(slip.grossSalaryPaise - 180_000);
    expect(slip.warnings.map((w) => w.code)).toEqual(["NO_ATTENDANCE_RECORDS"]);
  });

  it("runs rules in sequence order, each seeing earlier results", () => {
    const shuffled = structure();
    const slip = computePayslip(input(), { ...shuffled, rules: [...shuffled.rules].reverse() });
    expect(slip.lines.map((l) => l.code)).toEqual([
      "BASIC",
      "HRA",
      "TRANSPORT",
      "GROSS",
      "PF",
      "NET",
    ]);
    expect(line(slip, "HRA").basePaise).toBe(line(slip, "BASIC").amountPaise);
    expect(line(slip, "HRA").explanation).toBe("40% of basic (50000.00) = 20000.00.");
  });

  it("is configuration-driven: editing or deactivating a rule changes the result", () => {
    const hra50 = computePayslip(
      input(),
      structure([], (r) => (r.code === "HRA" ? { ...r, percentageMilli: 50_000 } : r)),
    );
    expect(line(hra50, "HRA").amountPaise).toBe(2_500_000);
    const noTransport = computePayslip(
      input(),
      structure([], (r) => (r.code === "TRANSPORT" ? { ...r, active: false } : r)),
    );
    expect(noTransport.lines.some((l) => l.code === "TRANSPORT")).toBe(false);
    // GROSS still mentions `transport`, which now evaluates to 0 instead of failing.
    expect(noTransport.grossSalaryPaise).toBe(7_000_000);
  });

  it("never runs an archived rule, even one left active", () => {
    const slip = computePayslip(
      input(),
      structure([], (r) => (r.code === "TRANSPORT" ? { ...r, isArchived: true } : r)),
    );
    expect(slip.lines.some((l) => l.code === "TRANSPORT")).toBe(false);
  });

  it("prorates unpaid leave and ignores paid or pending leave", () => {
    const unpaid = computePayslip(input({ leave: [leave({})] }), structure());
    expect(unpaid.unpaidLeaveDaysX100).toBe(500);
    expect(unpaid.basicSalaryPaise).toBe(3_863_636); // 50,000 × 17/22, half-up
    const paid = computePayslip(
      input({
        leave: [leave({ isPaid: true, typeCode: "PTO", durationX100: 300, endDate: "2025-04-09" })],
      }),
      structure(),
    );
    expect(paid.snapshot.context.leave.paidDaysX100).toBe(300);
    expect(paid.basicSalaryPaise).toBe(5_000_000);
    const pending = computePayslip(input({ leave: [leave({ status: "SUBMITTED" })] }), structure());
    expect(pending.basicSalaryPaise).toBe(5_000_000);
  });

  it("splits leave that crosses the period boundary by working days", () => {
    // 2025-03-27 (Thu) … 2025-04-02 (Wed): 5 working days, 2 of them in April.
    const slip = computePayslip(
      input({ leave: [leave({ startDate: "2025-03-27", endDate: "2025-04-02" })] }),
      structure(),
    );
    expect(slip.unpaidLeaveDaysX100).toBe(200);
  });

  it("caps PF with the formula", () => {
    expect(line(computePayslip(input(), structure()), "PF").amountPaise).toBe(180_000);
  });

  it("uses recorded attendance instead of assuming a full month", () => {
    const days = [
      "2025-04-01",
      "2025-04-02",
      "2025-04-03",
      "2025-04-04",
      "2025-04-07",
      "2025-04-08",
      "2025-04-09",
      "2025-04-10",
    ];
    const slip = computePayslip(input({ attendance: days.map((d) => present(d)) }), structure());
    expect(slip.workedDaysX100).toBe(800);
    expect(slip.basicSalaryPaise).toBe(1_818_182); // 50,000 × 8/22
    expect(slip.warnings).toEqual([]);
  });

  it("never counts archived attendance or rows outside the period", () => {
    const rows = [
      present("2025-04-01"),
      present("2025-04-02", { isArchived: true }),
      present("2025-05-01"),
    ];
    const ctx = buildContext(input({ attendance: rows }));
    expect(ctx.attendance.records).toBe(1);
  });

  it("counts half days, absences and missing check-outs", () => {
    const rows = [
      present("2025-04-01", { status: "HALF_DAY" }),
      present("2025-04-02", { status: "ABSENT", checkIn: null, checkOut: null }),
      present("2025-04-03", { status: "MISSING_CHECKOUT", checkOut: null }),
      present("2025-04-04", { checkOut: null }),
    ];
    const ctx = buildContext(input({ attendance: rows }));
    expect(ctx.attendance.presentDays.toString()).toBe("2.5");
    expect(ctx.attendance.absentDays.toString()).toBe("1.5");
    expect(ctx.attendance.missingCheckoutDays).toBe(2);
    expect(ctx.warnings.map((w) => w.code)).toContain("MISSING_CHECKOUT");
  });

  it("prorates a mid-month joiner by the employment window", () => {
    const contract = { ...input().contract, startDate: "2025-04-16" };
    const slip = computePayslip(
      input({
        contract,
        contracts: [contract],
        employee: { ...input().employee, hireDate: "2025-04-16" },
      }),
      structure(),
    );
    expect(slip.workedDaysX100).toBe(1100);
    expect(slip.warnings.find((w) => w.code === "PARTIAL_PERIOD")?.message).toBe(
      "Employed for 11 of 22 working days in this period (2025-04-16 to 2025-04-30); pay is prorated.",
    );
  });

  it("treats a mid-month renewal as continuous employment", () => {
    const old = {
      ...input().contract,
      id: "c0",
      contractNumber: "CTR-0",
      endDate: "2025-04-15",
      status: "EXPIRED" as const,
    };
    const renewed = { ...input().contract, startDate: "2025-04-16" };
    const slip = computePayslip(
      input({ contract: renewed, contracts: [old, renewed] }),
      structure(),
    );
    expect(slip.workedDaysX100).toBe(2200);
    expect(slip.warnings.some((w) => w.code === "PARTIAL_PERIOD")).toBe(false);
  });

  it("flags missing bank details", () => {
    const slip = computePayslip(
      input({ employee: { ...input().employee, hasBankDetails: false } }),
      structure(),
    );
    expect(slip.warnings.some((w) => w.code === "MISSING_BANK_DETAILS")).toBe(true);
  });

  it("normalises every wage type to a monthly figure", () => {
    const wage = (wageType: "ANNUAL" | "DAILY" | "HOURLY", wagePaise: number) => {
      const contract = { ...input().contract, wageType, wagePaise };
      return buildContext(input({ contract, contracts: [contract] })).monthlyWage.toFixed(2);
    };
    expect(wage("ANNUAL", 60_000_000)).toBe("50000.00");
    expect(wage("ANNUAL", 12_346_2)).toBe("102.88"); // 102.885 → half-even, like the old quantize()
    expect(wage("DAILY", 200_000)).toBe("44000.00"); // 2,000 × 22 working days
    expect(wage("HOURLY", 50_000)).toBe("86666.67"); // 500 × 40 h × 52 / 12
  });

  it("clamps a negative deduction to 0 and says so", () => {
    const slip = computePayslip(
      input(),
      structure([
        rule({
          code: "SURTAX",
          category: "DEDUCTION",
          sequence: 55,
          computationType: "FORMULA",
          formula: "(gross - 900000) * 0.1",
        }),
      ]),
    );
    expect(line(slip, "SURTAX").amountPaise).toBe(0);
    expect(line(slip, "SURTAX").explanation).toBe(
      "Formula `(gross - 900000) * 0.1` evaluated to -82700.00. Negative result treated as 0.",
    );
    expect(slip.warnings.some((w) => w.code === "NEGATIVE_DEDUCTION_CLAMPED")).toBe(true);
  });

  it("falls back to running gross and gross − deductions without GROSS/NET lines", () => {
    const rules = structure().rules.filter((r) => r.code !== "GROSS" && r.code !== "NET");
    const slip = computePayslip(input(), { code: "X", rules });
    expect(slip.grossSalaryPaise).toBe(7_300_000);
    expect(slip.netSalaryPaise).toBe(7_300_000 - 180_000);
  });

  it("warns about a negative net and a zero gross", () => {
    const slip = computePayslip(input(), {
      code: "X",
      rules: [rule({ code: "FINE", category: "DEDUCTION", sequence: 10, amountPaise: 100 })],
    });
    expect(slip.netSalaryPaise).toBe(-100);
    expect(slip.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(["NEGATIVE_NET_SALARY", "ZERO_GROSS_SALARY"]),
    );
  });

  it("refuses broken structures", () => {
    const ctx = buildContext(input());
    expect(() =>
      calculatePayroll(
        ctx,
        structure([], (r) => ({ ...r, active: false })),
      ),
    ).toThrow("Salary structure 'REGULAR' has no active rules.");
    expect(() =>
      calculatePayroll(
        ctx,
        structure([rule({ code: "BROKEN", category: "ALLOWANCE", sequence: 35 })]),
      ),
    ).toThrow(InvalidSalaryRuleError);
    expect(() =>
      calculatePayroll(
        ctx,
        structure([
          rule({
            code: "BADBASE",
            category: "ALLOWANCE",
            sequence: 36,
            computationType: "PERCENTAGE",
            percentageMilli: 10_000,
            percentageBase: "nope",
          }),
        ]),
      ),
    ).toThrow("Rule 'BADBASE' references unknown base 'nope'.");
    expect(() =>
      calculatePayroll(
        ctx,
        structure([
          rule({
            code: "INF",
            category: "ALLOWANCE",
            sequence: 37,
            computationType: "FORMULA",
            formula: "0 ** -1",
          }),
        ]),
      ),
    ).toThrow(FormulaError);
  });

  it("snapshots the rules and context so later edits never rewrite history", () => {
    const slip = computePayslip(input(), structure());
    expect(slip.snapshot.version).toBe(1);
    expect(slip.snapshot.lines.find((l) => l.code === "PF")?.formula).toBe(
      "min(basic * 0.12, 1800)",
    );
    expect(slip.snapshot.context.contract.number).toBe("CTR-0001");
    expect(slip.snapshot.totals.netPaise).toBe(slip.netSalaryPaise);
    expect(slip.snapshot.context.attendanceRatio).toBe("1.0000");
    expect(JSON.parse(JSON.stringify(slip.snapshot))).toEqual(slip.snapshot); // plain JSON
  });

  it("computes 500 payslips well inside the speed budget", () => {
    const start = performance.now();
    for (let i = 0; i < 500; i++) computePayslip(input(), structure());
    expect(performance.now() - start).toBeLessThan(5_000);
  });
});
