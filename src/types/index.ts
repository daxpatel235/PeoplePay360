export type Department =
  | "Engineering"
  | "Product"
  | "Sales"
  | "Finance"
  | "HR"
  | "Operations";

export type EmployeeStatus = "Active" | "On Leave" | "Inactive";

/**
 * The three roles HR Manager can assign. There is no "Employee" role: any
 * user with no assigned role still has a self-service baseline (own
 * profile/payslips/attendance, own time off requests) - see
 * backend/app/core/permissions.py SELF_SERVICE. `role` is null for such a
 * user, and `null` is not itself an assignable value.
 */
export type Role = "HR Manager" | "HR Payroll User" | "HR Payroll Manager";

/** Backend role name <-> frontend display label. */
export const ROLE_NAME_TO_LABEL: Record<string, Role> = {
  HR_MANAGER: "HR Manager",
  HR_PAYROLL_USER: "HR Payroll User",
  HR_PAYROLL_MANAGER: "HR Payroll Manager",
};

export const ROLE_LABEL_TO_NAME: Record<Role, string> = {
  "HR Manager": "HR_MANAGER",
  "HR Payroll User": "HR_PAYROLL_USER",
  "HR Payroll Manager": "HR_PAYROLL_MANAGER",
};

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  /** null = no assigned role; self-service baseline only. */
  role: Role | null;
  avatar: string;
  title: string;
  /** Effective backend permission codes (role + per-user overrides). */
  permissions: string[];
  employeeId: string | null;
  /** The tenant this user belongs to; every API read is scoped to it. */
  organizationId: string;
  organizationName: string;
}

export type WorkingScheduleType = "Fixed" | "Flexible" | "Shift-Based" | "Remote";

export interface WorkingSchedule {
  id: string;
  code: string;
  name: string;
  type: WorkingScheduleType;
  daysPerWeek: number;
  hoursPerDay: number;
  weeklyHours: number;
  workDays: string[]; // e.g. ["Mon","Tue","Wed","Thu","Fri"]
  startTime: string; // "09:30"
  endTime: string; // "18:30"
  breakMinutes: number;
  shiftPattern?: string; // e.g. "Rotational A/B/C" for shift-based
  assignedEmployees: number;
  status: "Active" | "Draft" | "Archived";
}

export interface Employee {
  id: string; // EMP-00128
  name: string;
  role: string;
  department: Department;
  email: string;
  phone: string;
  status: EmployeeStatus;
  joiningDate: string;
  contract: string;
  pan: string;
  avatar: string;
  attendanceRate: number; // e.g. 96.8
  attendanceDays: {
    present: number;
    paidLeave: number;
    unexcused: number;
  };
  baseWage: number;
  ctcAnnual: number;
  bankAccount: string;
  ifsc: string;
  pfNumber?: string;
  uan?: string;
  workingScheduleId?: string;
}

export interface RuleDefinition {
  id: string;
  name: string;
  code: string;
  type: "earning" | "deduction";
  paradigm: "Anchor" | "Fixed Base" | "Percentage" | "Fixed Amount" | "Formula" | "Slab Table" | "Dynamic Engine";
  logicDescription: string;
  taxClassification?: string;
  statuteAuthority?: string;
  computedAmount: number;
  editable?: boolean;
}

export interface SalaryStructure {
  id: string;
  name: string;
  code: string;
  schedule: string;
  currency: string;
  revision: string;
  earningsRules: RuleDefinition[];
  deductionRules: RuleDefinition[];
  baseWage: number;
}

export interface PayrunStep {
  stepNumber: number;
  title: string;
  description: string;
  status: "completed" | "active" | "pending";
  errorsCount: number;
}

export interface PayrunBatch {
  id: string;
  batchNumber: string; // PR-2026-09
  period: string; // September 2026
  status: "Draft" | "Calculated" | "Approved" | "Disbursed";
  totalEmployees: number;
  grossAmount: number;
  netAmount: number;
  deductionsAmount: number;
  currentStep: number;
  totalSteps: number;
  steps: PayrunStep[];
}

export interface PendingAuthorization {
  id: string;
  employeeId: string;
  employeeName: string;
  role: string;
  type: "Paid Leave" | "Sick Leave" | "Contract Renewal" | "Arrear Payout";
  daysOrTerm: string;
  periodOrReason: string;
  date: string;
  status: "pending" | "approved" | "rejected";
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  timestamp: string;
  ipAddress?: string;
  type: "primary" | "tertiary" | "error" | "secondary";
}

export interface FinancialTrendDataPoint {
  month: string;
  gross: number;
  net: number;
  deductions: number;
  ctc: number;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  department: Department;
  shift: string;
  checkIn: string;
  checkOut: string;
  status: "On-time" | "Late" | "Leave" | "Absent";
  workHours: number;
}

export interface ContractItem {
  id: string;
  contractCode: string;
  employeeId: string;
  employeeName: string;
  role: string;
  department: Department;
  contractType: "Full-Time Standard" | "Executive Contract" | "Consultant Term" | "Probationary";
  startDate: string;
  endDate: string;
  expiryDaysRemaining: number;
  ctcAnnual: number;
  status: "Active" | "Expiring Soon" | "Expired" | "Draft";
}

export interface PayslipItem {
  id: string;
  slipNumber: string; // PS-202609-00128
  employeeId: string;
  employeeName: string;
  role: string;
  department: Department;
  pan: string;
  period: string; // September 2026
  payDate: string; // 30 Sep 2026
  bankAccount: string;
  ifsc: string;
  workingDays: number;
  presentDays: number;
  lossOfPayDays: number;
  basic: number;
  hra: number;
  transport: number;
  special: number;
  grossEarnings: number;
  pf: number;
  pt: number;
  tds: number;
  totalDeductions: number;
  netPayable: number;
  status: "Paid" | "Approved" | "Pending";
}
