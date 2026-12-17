/**
 * Builds the calculation context for one employee and period (old `engines/context.py`):
 * working days, the employment window, attendance, approved leave, the monthly wage and the
 * warnings. Pure: the caller loads the rows; this module only computes.
 *
 * Every bare `quantize()` of the old code (wage ÷ 12, leave split, attendance ratio) rounds
 * half-even, and is mirrored with `quantizeHalfEven`, so results match to the paisa.
 */
import type {
  AttendanceStatus,
  ContractStatus,
  TimeOffStatus,
  TimeOffUnit,
  WageType,
} from "@peoplepay360/shared";
import { maxDate, minDate, type IsoDate } from "./dates.js";
import { dec, fromPaise, fromX100, ONE, quantizeHalfEven, ZERO, type Dec } from "./decimal.js";
import { PAYROLL_ELIGIBLE_CONTRACT_STATUSES } from "./contracts.js";
import { workingDaysInPeriod, type Schedule } from "./schedule.js";

export interface EmployeeInput {
  id: string;
  employeeCode: string;
  fullName: string;
  department: string;
  jobPosition: string;
  hireDate: IsoDate | null;
  terminationDate: IsoDate | null;
  /** Bank account number AND IFSC are both present. */
  hasBankDetails: boolean;
}

export interface ContractInput {
  id: string;
  contractNumber: string;
  startDate: IsoDate;
  endDate: IsoDate | null;
  status: ContractStatus;
  wagePaise: number;
  wageType: WageType;
}

export interface AttendanceInput {
  date: IsoDate;
  status: AttendanceStatus;
  checkIn: string | null;
  checkOut: string | null;
  workedHoursX100: number;
  overtimeHoursX100: number;
  isArchived: boolean;
}

export interface LeaveInput {
  startDate: IsoDate;
  endDate: IsoDate;
  durationX100: number;
  status: TimeOffStatus;
  typeCode: string;
  unit: TimeOffUnit;
  isPaid: boolean;
}

export interface ContextInput {
  employee: EmployeeInput;
  /** The contract whose terms apply (from `resolveContract`). */
  contract: ContractInput;
  /**
   * Every contract of the employee (any status). The employment window spans all payroll-eligible
   * contracts that touch the period, so a mid-month renewal is not a gap.
   */
  contracts: readonly ContractInput[];
  /** The contract's schedule, else the employee's, else `null` (Mon–Fri). */
  schedule: Schedule | null;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  /** Attendance rows; rows outside the period or archived are ignored here. */
  attendance: readonly AttendanceInput[];
  /** Leave requests; only APPROVED ones overlapping the period count. */
  leave: readonly LeaveInput[];
}

export interface PayrollWarning {
  code: string;
  message: string;
}

export interface AttendanceSummary {
  presentDays: Dec;
  absentDays: Dec;
  attendanceHours: Dec;
  overtimeHours: Dec;
  missingCheckoutDays: number;
  records: number;
}

export interface LeaveSummary {
  totalDays: Dec;
  paidDays: Dec;
  unpaidDays: Dec;
  /** Leave days per time-off type code, in first-seen order. */
  byType: Map<string, Dec>;
}

export interface CalculationContext {
  employee: EmployeeInput;
  contract: ContractInput;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  workingDays: Dec;
  employedDays: Dec;
  workedDays: Dec;
  attendance: AttendanceSummary;
  leave: LeaveSummary;
  contractWage: Dec;
  monthlyWage: Dec;
  attendanceRatio: Dec;
  warnings: PayrollWarning[];
}

/** Normalises any wage type to a monthly figure (old `_monthly_wage`). */
export function monthlyWage(
  contract: Pick<ContractInput, "wagePaise" | "wageType">,
  schedule: Schedule | null,
  workingDays: Dec,
): Dec {
  const wage = fromPaise(contract.wagePaise);
  switch (contract.wageType) {
    case "MONTHLY":
      return quantizeHalfEven(wage, 2);
    case "ANNUAL":
      return quantizeHalfEven(wage.div(12), 2);
    case "DAILY": {
      // A day rate is worth the working days the schedule has in this period (22 if none).
      const days = workingDays.gt(0) ? workingDays : dec(22);
      return quantizeHalfEven(wage.times(days), 2);
    }
    case "HOURLY": {
      let weekly = schedule ? fromX100(schedule.weeklyHoursX100) : dec(40);
      if (weekly.lte(0)) weekly = dec(40);
      // 52 weeks / 12 months
      return quantizeHalfEven(wage.times(weekly).times(52).div(12), 2);
    }
  }
}

function summariseAttendance(
  rows: readonly AttendanceInput[],
  start: IsoDate,
  end: IsoDate,
): AttendanceSummary {
  // Archived rows were withdrawn from the register: they never count toward pay.
  const records = rows.filter((r) => !r.isArchived && r.date >= start && r.date <= end);
  const half = dec("0.5");
  const summary: AttendanceSummary = {
    presentDays: ZERO,
    absentDays: ZERO,
    attendanceHours: ZERO,
    overtimeHours: ZERO,
    missingCheckoutDays: 0,
    records: records.length,
  };
  for (const r of records) {
    summary.attendanceHours = summary.attendanceHours.plus(fromX100(r.workedHoursX100));
    summary.overtimeHours = summary.overtimeHours.plus(fromX100(r.overtimeHoursX100));
    switch (r.status) {
      case "ABSENT":
        summary.absentDays = summary.absentDays.plus(1);
        break;
      case "HALF_DAY":
        summary.presentDays = summary.presentDays.plus(half);
        summary.absentDays = summary.absentDays.plus(half);
        break;
      case "MISSING_CHECKOUT":
        summary.missingCheckoutDays++;
        summary.presentDays = summary.presentDays.plus(1);
        break;
      default:
        // PRESENT, LATE, OVERTIME, CORRECTED
        summary.presentDays = summary.presentDays.plus(1);
    }
    if (r.checkIn !== null && r.checkOut === null && r.status !== "MISSING_CHECKOUT") {
      summary.missingCheckoutDays++;
    }
  }
  return summary;
}

function summariseLeave(
  rows: readonly LeaveInput[],
  start: IsoDate,
  end: IsoDate,
  schedule: Schedule | null,
): LeaveSummary {
  const summary: LeaveSummary = {
    totalDays: ZERO,
    paidDays: ZERO,
    unpaidDays: ZERO,
    byType: new Map(),
  };
  for (const r of rows) {
    // Kept from the old app: the type's `payroll_integration` flag is not consulted (OLD_APP_MAP §9.1).
    if (r.status !== "APPROVED" || r.startDate > end || r.endDate < start) continue;
    // Only the part inside the period counts, measured in *working* days.
    const inPeriodDays = workingDaysInPeriod(
      schedule,
      maxDate(r.startDate, start),
      minDate(r.endDate, end),
    );
    const fullDays = workingDaysInPeriod(schedule, r.startDate, r.endDate);
    let duration: Dec;
    if (r.unit === "HOURS") {
      // Kept from the old app: an hour-based request counts each of its working days as a
      // whole leave day, whatever the hours requested (see OLD_APP_MAP §9).
      duration = dec(inPeriodDays);
    } else if (fullDays > 0) {
      // Keep the requested amount (it may be a half day), scaled by the share in this period.
      duration = quantizeHalfEven(fromX100(r.durationX100).times(inPeriodDays).div(fullDays), 2);
    } else {
      duration = ZERO;
    }
    summary.totalDays = summary.totalDays.plus(duration);
    if (r.isPaid) summary.paidDays = summary.paidDays.plus(duration);
    else summary.unpaidDays = summary.unpaidDays.plus(duration);
    summary.byType.set(r.typeCode, (summary.byType.get(r.typeCode) ?? ZERO).plus(duration));
  }
  return summary;
}

export function buildContext(input: ContextInput): CalculationContext {
  const { employee, contract, schedule, periodStart, periodEnd } = input;

  const workingDays = dec(workingDaysInPeriod(schedule, periodStart, periodEnd));

  // The part of the period the person was employed. It spans every payroll-eligible contract that
  // touches the period (a mid-month renewal is not a gap), clipped by hire/termination dates.
  const covering = input.contracts.filter(
    (c) =>
      c.startDate <= periodEnd &&
      (c.endDate === null || c.endDate >= periodStart) &&
      PAYROLL_ELIGIBLE_CONTRACT_STATUSES.has(c.status),
  );
  const windowContracts = covering.length > 0 ? covering : [contract];
  const firstStart = minDate(...windowContracts.map((c) => c.startDate));
  const lastEnd = windowContracts.some((c) => c.endDate === null)
    ? null
    : maxDate(...windowContracts.map((c) => c.endDate!));
  const windowStart = maxDate(
    ...[periodStart, firstStart, employee.hireDate].filter((d): d is IsoDate => d !== null),
  );
  const windowEnd = minDate(
    ...[periodEnd, lastEnd, employee.terminationDate].filter((d): d is IsoDate => d !== null),
  );
  const employedDays =
    windowEnd < windowStart ? ZERO : dec(workingDaysInPeriod(schedule, windowStart, windowEnd));

  const attendance = summariseAttendance(input.attendance, periodStart, periodEnd);
  const leave = summariseLeave(input.leave, periodStart, periodEnd, schedule);
  const monthly = monthlyWage(contract, schedule, workingDays);

  // Payable days = employed working days − unpaid leave. With no attendance recorded at all,
  // full attendance is assumed (and flagged) instead of paying everyone zero.
  let workedDays = employedDays.minus(leave.unpaidDays);
  if (attendance.records > 0) {
    const recorded = attendance.presentDays.plus(leave.totalDays);
    // Python's min() returns the first of equal values.
    workedDays = recorded.lt(workedDays) ? recorded : workedDays;
  }
  if (workedDays.lt(0)) workedDays = ZERO;

  const attendanceRatio = workingDays.lte(0)
    ? ONE
    : quantizeHalfEven(
        (() => {
          const ratio = workedDays.div(workingDays);
          return ONE.lt(ratio) ? ONE : ratio;
        })(),
        4,
      );

  const warnings: PayrollWarning[] = [];
  if (attendance.records === 0) {
    warnings.push({
      code: "NO_ATTENDANCE_RECORDS",
      message: "No attendance records exist for this period; full attendance assumed.",
    });
  }
  if (attendance.missingCheckoutDays > 0) {
    warnings.push({
      code: "MISSING_CHECKOUT",
      message: `${attendance.missingCheckoutDays} attendance record(s) have no check-out.`,
    });
  }
  if (employedDays.lt(workingDays)) {
    warnings.push({
      code: "PARTIAL_PERIOD",
      message:
        `Employed for ${employedDays.toString()} of ${workingDays.toString()} working days in this period ` +
        `(${windowStart} to ${windowEnd}); pay is prorated.`,
    });
  }
  if (workingDays.lte(0)) {
    warnings.push({
      code: "NO_WORKING_DAYS",
      message: "The working schedule yields zero working days for this period.",
    });
  }
  if (!employee.hasBankDetails) {
    warnings.push({
      code: "MISSING_BANK_DETAILS",
      message: "Employee is missing bank details required for payment.",
    });
  }

  return {
    employee,
    contract,
    periodStart,
    periodEnd,
    workingDays,
    employedDays,
    workedDays,
    attendance,
    leave,
    contractWage: fromPaise(contract.wagePaise),
    monthlyWage: monthly,
    attendanceRatio,
    warnings,
  };
}

/** Built-in formula variables (old `CalculationContext.variables()`, without rule outputs). */
export function builtinVariables(ctx: CalculationContext): Map<string, Dec> {
  return new Map<string, Dec>([
    ["contract_wage", ctx.contractWage],
    ["monthly_wage", ctx.monthlyWage],
    ["working_days", ctx.workingDays],
    ["worked_days", ctx.workedDays],
    ["attendance_hours", ctx.attendance.attendanceHours],
    ["overtime_hours", ctx.attendance.overtimeHours],
    ["present_days", ctx.attendance.presentDays],
    ["absent_days", ctx.attendance.absentDays],
    ["leave_days", ctx.leave.totalDays],
    ["paid_leave_days", ctx.leave.paidDays],
    ["unpaid_leave_days", ctx.leave.unpaidDays],
    ["attendance_ratio", ctx.attendanceRatio],
  ]);
}
