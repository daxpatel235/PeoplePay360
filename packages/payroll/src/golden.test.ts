/**
 * Golden tests: the new engine must reproduce the OLD Python engine exactly, to the paisa.
 * 500 generated payslips and 4,000 formulas from `golden/*.json`: every line, total, warning, error.
 *
 * The data comes from `golden/generate.py`, which ran the old app's own code (every wage type,
 * schedule, contract situation, attendance status and leave shape). Regenerate it only when the
 * old engine changes.
 */
import { readFileSync } from "node:fs";
import {
  parseHundredths,
  parsePercent,
  parseRupees,
  type AttendanceStatus,
  type ComputationType,
  type ContractStatus,
  type RuleCategory,
  type TimeOffStatus,
  type TimeOffUnit,
  type WageType,
} from "@peoplepay360/shared";
import { describe, expect, it } from "vitest";
import {
  computePayslip,
  dec,
  evaluateFormula,
  FormulaError,
  PayrollError,
  resolveContract,
  weeklyHoursX100,
  type ContextInput,
  type ContractInput,
  type Schedule,
  type ScheduleDay,
  type SalaryRuleInput,
} from "./index.js";

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`../golden/${name}`, import.meta.url), "utf8")) as T;

interface GoldenRule {
  code: string;
  name: string;
  category: RuleCategory;
  sequence: number;
  computationType: ComputationType;
  amount: string | null;
  percentage: string | null;
  percentageBase: string | null;
  formula: string | null;
  active: boolean;
  contributesToGross: boolean;
}

interface GoldenScenario {
  name: string;
  periodStart: string;
  periodEnd: string;
  schedule: string;
  employee: {
    hireDate: string;
    terminationDate: string | null;
    hasBankDetails: boolean;
    code: string;
    name: string;
  };
  contracts: {
    number: string;
    startDate: string;
    endDate: string | null;
    status: ContractStatus;
    wage: string;
    wageType: WageType;
    structure: string;
  }[];
  attendance: {
    date: string;
    status: AttendanceStatus;
    checkIn: string | null;
    checkOut: string | null;
    workedHours: string;
    overtimeHours: string;
    isArchived: boolean;
  }[];
  leave: {
    typeCode: string;
    unit: TimeOffUnit;
    isPaid: boolean;
    startDate: string;
    endDate: string;
    duration: string;
    status: TimeOffStatus;
  }[];
  error?: { code: string; message: string };
  expected?: {
    contractNumber: string;
    lines: {
      code: string;
      category: string;
      sequence: number;
      computationType: string;
      amount: string;
      baseAmount: string | null;
      percentage: string | null;
      explanation: string;
    }[];
    totals: Record<"basic" | "gross" | "total_allowances" | "total_deductions" | "net", string>;
    warnings: { code: string; message: string }[];
    workingDays: string;
    workedDays: string;
    monthlyWage: string;
    attendanceRatio: string;
    attendance: Record<
      "present_days" | "absent_days" | "attendance_hours" | "overtime_hours",
      string
    > & {
      records: number;
    };
    leave: {
      total_days: string;
      paid_days: string;
      unpaid_days: string;
      by_type: Record<string, string>;
    };
    weeklyHours: string | null;
  };
}

interface PayslipGolden {
  schedules: Record<string, ScheduleDay[] | null>;
  structures: Record<string, GoldenRule[]>;
  scenarios: GoldenScenario[];
}

interface FormulaGolden {
  variables: Record<string, string>;
  cases: { formula: string; result?: string; error?: { code: string; message: string } }[];
}

const payslipGolden = read<PayslipGolden>("payslips.json");
const formulaGolden = read<FormulaGolden>("formulas.json");

/** Python prints values with varying scale ("17", "17.00", "0E-8"): compare by value. */
const sameValue = (python: string, ours: string | number) => dec(python).eq(dec(ours));
const x100 = (python: string) => Math.round(dec(python).times(100).toNumber());

function scheduleFor(code: string): Schedule | null {
  const days = payslipGolden.schedules[code];
  if (!days) return null;
  return { days, weeklyHoursX100: weeklyHoursX100(days) };
}

function rulesFor(code: string): SalaryRuleInput[] {
  const rules = payslipGolden.structures[code];
  if (!rules) throw new Error(`No structure ${code}`);
  return rules.map((r) => ({
    id: null,
    code: r.code,
    name: r.name,
    category: r.category,
    sequence: r.sequence,
    computationType: r.computationType,
    amountPaise: r.amount === null ? null : parseRupees(r.amount),
    percentageMilli: r.percentage === null ? null : parsePercent(r.percentage),
    percentageBase: r.percentageBase,
    formula: r.formula,
    active: r.active,
    isArchived: false,
    contributesToGross: r.contributesToGross,
  }));
}

function run(s: GoldenScenario) {
  const contracts: (ContractInput & { structure: string })[] = s.contracts.map((c) => ({
    id: c.number,
    contractNumber: c.number,
    startDate: c.startDate,
    endDate: c.endDate,
    status: c.status,
    wagePaise: parseRupees(c.wage),
    wageType: c.wageType,
    structure: c.structure,
  }));
  const contract = resolveContract(contracts, s.periodStart, s.periodEnd, s.employee.code);
  const input: ContextInput = {
    employee: {
      id: s.employee.code,
      employeeCode: s.employee.code,
      fullName: s.employee.name,
      department: "Engineering",
      jobPosition: "Engineer",
      hireDate: s.employee.hireDate,
      terminationDate: s.employee.terminationDate,
      hasBankDetails: s.employee.hasBankDetails,
    },
    contract,
    contracts,
    schedule: scheduleFor(s.schedule),
    periodStart: s.periodStart,
    periodEnd: s.periodEnd,
    attendance: s.attendance.map((a) => ({
      date: a.date,
      status: a.status,
      checkIn: a.checkIn,
      checkOut: a.checkOut,
      workedHoursX100: parseHundredths(a.workedHours),
      overtimeHoursX100: parseHundredths(a.overtimeHours),
      isArchived: a.isArchived,
    })),
    leave: s.leave.map((l) => ({
      startDate: l.startDate,
      endDate: l.endDate,
      durationX100: parseHundredths(l.duration),
      status: l.status,
      typeCode: l.typeCode,
      unit: l.unit,
      isPaid: l.isPaid,
    })),
  };
  return {
    contract,
    slip: computePayslip(input, { code: contract.structure, rules: rulesFor(contract.structure) }),
  };
}

describe("golden payslips (old Python engine vs new engine)", () => {
  it("covers both computed payslips and failures", () => {
    const computed = payslipGolden.scenarios.filter((s) => s.expected).length;
    expect(computed).toBeGreaterThan(400);
    expect(payslipGolden.scenarios.length - computed).toBeGreaterThan(20);
  });

  it.each(payslipGolden.scenarios.map((s) => [s.name, s] as const))("%s", (_name, s) => {
    if (s.error) {
      let thrown: unknown;
      try {
        run(s);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(PayrollError);
      expect({
        code: (thrown as PayrollError).code,
        message: (thrown as PayrollError).message,
      }).toEqual(s.error);
      return;
    }

    const expected = s.expected!;
    const { contract, slip } = run(s);
    expect(contract.contractNumber).toBe(expected.contractNumber);

    // Every line, to the paisa, with the same explanation text.
    expect(
      slip.lines.map((l) => ({
        code: l.code,
        category: l.category,
        sequence: l.sequence,
        computationType: l.computationType,
        amountPaise: l.amountPaise,
        basePaise: l.basePaise,
        percentageMilli: l.percentageMilli,
        explanation: l.explanation,
      })),
    ).toEqual(
      expected.lines.map((l) => ({
        code: l.code,
        category: l.category,
        sequence: l.sequence,
        computationType: l.computationType,
        amountPaise: x100(l.amount),
        basePaise: l.baseAmount === null ? null : x100(l.baseAmount),
        percentageMilli: l.percentage === null ? null : parsePercent(l.percentage),
        explanation: l.explanation,
      })),
    );

    expect({
      basic: slip.basicSalaryPaise,
      gross: slip.grossSalaryPaise,
      allowances: slip.totalAllowancesPaise,
      deductions: slip.totalDeductionsPaise,
      net: slip.netSalaryPaise,
    }).toEqual({
      basic: x100(expected.totals.basic),
      gross: x100(expected.totals.gross),
      allowances: x100(expected.totals.total_allowances),
      deductions: x100(expected.totals.total_deductions),
      net: x100(expected.totals.net),
    });

    expect(slip.warnings).toEqual(expected.warnings);

    const ctx = slip.snapshot.context;
    expect(ctx.workingDaysX100).toBe(x100(expected.workingDays));
    expect(ctx.workedDaysX100).toBe(x100(expected.workedDays));
    expect(ctx.monthlyWagePaise).toBe(x100(expected.monthlyWage));
    expect(sameValue(expected.attendanceRatio, ctx.attendanceRatio)).toBe(true);
    expect(ctx.attendance).toEqual({
      presentDaysX100: x100(expected.attendance.present_days),
      absentDaysX100: x100(expected.attendance.absent_days),
      attendanceHoursX100: x100(expected.attendance.attendance_hours),
      overtimeHoursX100: x100(expected.attendance.overtime_hours),
      records: expected.attendance.records,
    });
    expect(ctx.leave).toEqual({
      totalDaysX100: x100(expected.leave.total_days),
      paidDaysX100: x100(expected.leave.paid_days),
      unpaidDaysX100: x100(expected.leave.unpaid_days),
      byTypeX100: Object.fromEntries(
        Object.entries(expected.leave.by_type).map(([k, v]) => [k, x100(v)]),
      ),
    });
    if (expected.weeklyHours !== null) {
      expect(scheduleFor(s.schedule)!.weeklyHoursX100).toBe(x100(expected.weeklyHours));
    }
  });
});

/**
 * Where the new evaluator deliberately accepts what the old one refused. Each turns an old error
 * into a result; none changes a value the old app produced.
 */
function isAcceptedImprovement(formula: string, pythonMessage: string): boolean {
  // `and` / `or` now short-circuit, so a guarded division no longer fails.
  if (/\b(and|or)\b/.test(formula) && /Division by zero|Arithmetic error/.test(pythonMessage))
    return true;
  // Leading whitespace and line breaks are now accepted.
  if (/unexpected indent|invalid syntax/.test(pythonMessage) && /^\s|\n/.test(formula)) return true;
  return false;
}

/** Messages that must match the old app word for word (the rest are syntax-error wording). */
const EXACT_MESSAGES =
  /^(Unknown variable|Function '|Exponents larger|round\(\) supports|Formula is empty)/;

describe("golden formulas (old Python evaluator vs new evaluator)", () => {
  const variables = new Map(Object.entries(formulaGolden.variables).map(([k, v]) => [k, dec(v)]));
  const improvements: string[] = [];

  it.each(formulaGolden.cases.map((c, i) => [i, c.formula, c] as const))(
    "#%i %s",
    (_i, formula, c) => {
      let result: string | undefined;
      let error: unknown;
      try {
        result = evaluateFormula(formula, variables).toString();
      } catch (e) {
        error = e;
      }

      if (c.result !== undefined) {
        expect(error).toBeUndefined();
        expect(sameValue(c.result, result!), `${formula}: python ${c.result}, ours ${result}`).toBe(
          true,
        );
        return;
      }

      const pythonError = c.error!;
      if (error === undefined) {
        expect(
          isAcceptedImprovement(formula, pythonError.message),
          `${formula}: python failed with "${pythonError.message}" but we returned ${result}`,
        ).toBe(true);
        improvements.push(formula);
        return;
      }
      expect(error).toBeInstanceOf(FormulaError);
      if (EXACT_MESSAGES.test(pythonError.message)) {
        expect((error as FormulaError).message).toBe(pythonError.message);
      }
    },
  );

  it("keeps the accepted improvements rare", () => {
    expect(improvements.length).toBeLessThan(formulaGolden.cases.length * 0.05);
  });
});
