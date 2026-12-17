/**
 * Turns a context + engine result into what is stored on a payslip: the column values and the
 * immutable `calculation_snapshot` (versioned, integers only, like the database).
 */
import type { WageType } from "@peoplepay360/shared";
import {
  buildContext,
  type CalculationContext,
  type ContextInput,
  type PayrollWarning,
} from "./context.js";
import type { IsoDate } from "./dates.js";
import { toScaledInteger, type Dec } from "./decimal.js";
import {
  calculatePayroll,
  type CalculatedLine,
  type PayrollResult,
  type SalaryStructureInput,
} from "./engine.js";

export interface PayslipSnapshot {
  version: 1;
  lines: CalculatedLine[];
  totals: {
    basicPaise: number;
    grossPaise: number;
    totalAllowancesPaise: number;
    totalDeductionsPaise: number;
    netPaise: number;
  };
  context: {
    employee: { id: string; code: string; name: string; department: string; jobPosition: string };
    contract: {
      id: string;
      number: string;
      wagePaise: number;
      wageType: WageType;
      startDate: IsoDate;
      endDate: IsoDate | null;
    };
    period: { start: IsoDate; end: IsoDate };
    workingDaysX100: number;
    employedDaysX100: number;
    workedDaysX100: number;
    monthlyWagePaise: number;
    /** Decimal text with 4 places, e.g. "0.9545". */
    attendanceRatio: string;
    attendance: {
      presentDaysX100: number;
      absentDaysX100: number;
      attendanceHoursX100: number;
      overtimeHoursX100: number;
      records: number;
    };
    leave: {
      totalDaysX100: number;
      paidDaysX100: number;
      unpaidDaysX100: number;
      byTypeX100: Record<string, number>;
    };
  };
  warnings: PayrollWarning[];
}

/** The payslip's own columns (everything except ids, references and status). */
export interface ComputedPayslip {
  workingDaysX100: number;
  workedDaysX100: number;
  leaveDaysX100: number;
  unpaidLeaveDaysX100: number;
  overtimeHoursX100: number;
  basicSalaryPaise: number;
  grossSalaryPaise: number;
  totalAllowancesPaise: number;
  totalDeductionsPaise: number;
  netSalaryPaise: number;
  lines: CalculatedLine[];
  warnings: PayrollWarning[];
  snapshot: PayslipSnapshot;
}

const x100 = (value: Dec, what: string): number => toScaledInteger(value, 2, what);

export function buildSnapshot(ctx: CalculationContext, result: PayrollResult): PayslipSnapshot {
  const byTypeX100: Record<string, number> = {};
  for (const [code, days] of ctx.leave.byType) byTypeX100[code] = x100(days, "Leave days");
  return {
    version: 1,
    lines: result.lines,
    totals: {
      basicPaise: result.basicPaise,
      grossPaise: result.grossPaise,
      totalAllowancesPaise: result.totalAllowancesPaise,
      totalDeductionsPaise: result.totalDeductionsPaise,
      netPaise: result.netPaise,
    },
    context: {
      employee: {
        id: ctx.employee.id,
        code: ctx.employee.employeeCode,
        name: ctx.employee.fullName,
        department: ctx.employee.department,
        jobPosition: ctx.employee.jobPosition,
      },
      contract: {
        id: ctx.contract.id,
        number: ctx.contract.contractNumber,
        wagePaise: ctx.contract.wagePaise,
        wageType: ctx.contract.wageType,
        startDate: ctx.contract.startDate,
        endDate: ctx.contract.endDate,
      },
      period: { start: ctx.periodStart, end: ctx.periodEnd },
      workingDaysX100: x100(ctx.workingDays, "Working days"),
      employedDaysX100: x100(ctx.employedDays, "Employed days"),
      workedDaysX100: x100(ctx.workedDays, "Worked days"),
      monthlyWagePaise: x100(ctx.monthlyWage, "Monthly wage"),
      attendanceRatio: ctx.attendanceRatio.toFixed(4),
      attendance: {
        presentDaysX100: x100(ctx.attendance.presentDays, "Present days"),
        absentDaysX100: x100(ctx.attendance.absentDays, "Absent days"),
        attendanceHoursX100: x100(ctx.attendance.attendanceHours, "Attendance hours"),
        overtimeHoursX100: x100(ctx.attendance.overtimeHours, "Overtime hours"),
        records: ctx.attendance.records,
      },
      leave: {
        totalDaysX100: x100(ctx.leave.totalDays, "Leave days"),
        paidDaysX100: x100(ctx.leave.paidDays, "Paid leave days"),
        unpaidDaysX100: x100(ctx.leave.unpaidDays, "Unpaid leave days"),
        byTypeX100,
      },
    },
    warnings: result.warnings,
  };
}

/** Runs the engine for one employee and period and returns everything a payslip stores. */
export function computePayslip(
  input: ContextInput,
  structure: SalaryStructureInput,
): ComputedPayslip {
  const ctx = buildContext(input);
  const result = calculatePayroll(ctx, structure);
  const snapshot = buildSnapshot(ctx, result);
  return {
    workingDaysX100: snapshot.context.workingDaysX100,
    workedDaysX100: snapshot.context.workedDaysX100,
    leaveDaysX100: snapshot.context.leave.totalDaysX100,
    unpaidLeaveDaysX100: snapshot.context.leave.unpaidDaysX100,
    overtimeHoursX100: snapshot.context.attendance.overtimeHoursX100,
    basicSalaryPaise: result.basicPaise,
    grossSalaryPaise: result.grossPaise,
    totalAllowancesPaise: result.totalAllowancesPaise,
    totalDeductionsPaise: result.totalDeductionsPaise,
    netSalaryPaise: result.netPaise,
    lines: result.lines,
    warnings: result.warnings,
    snapshot,
  };
}
