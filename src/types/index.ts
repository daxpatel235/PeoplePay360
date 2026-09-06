export type Department =
  | "Engineering"
  | "Product"
  | "Sales"
  | "Finance"
  | "HR"
  | "Operations";

export type EmployeeStatus = "Active" | "On Leave" | "Inactive";

/**
 * The four roles, in descending authority.
 *
 * - Admin is unlimited: every permission, and the only role that can
 *   administer users, roles and the audit log.
 * - HR Payroll Manager and HR Manager are PEERS with different jobs, not a
 *   hierarchy: Payroll Manager owns money (payruns, payslips, payments,
 *   salary configuration), HR Manager owns people (employees, contracts,
 *   schedules, attendance, leave approval). Each reads the other's data but
 *   never writes it.
 * - HR Payroll User is self-service only.
 *
 * There is no "Employee" role: any user with no assigned role still has a
 * self-service baseline (own profile/payslips/attendance, own time off
 * requests) - see backend/app/core/permissions.py SELF_SERVICE. `role` is
 * null for such a user, and `null` is not itself an assignable value.
 */
export type Role =
  | "Admin"
  | "HR Manager"
  | "HR Payroll Manager"
  | "User"
  | "HR Payroll User";

export type RoleCode = "ADMIN" | "HR_MANAGER" | "HR_PAYROLL_MANAGER" | "USER";

/** Backend role name <-> frontend display label. */
export const ROLE_NAME_TO_LABEL: Record<string, Role> = {
  ADMIN: "Admin",
  HR_MANAGER: "HR Manager",
  HR_PAYROLL_MANAGER: "HR Payroll Manager",
  USER: "User",
  HR_PAYROLL_USER: "User",
};

export const ROLE_LABEL_TO_NAME: Record<Role, RoleCode> = {
  Admin: "ADMIN",
  "HR Manager": "HR_MANAGER",
  "HR Payroll Manager": "HR_PAYROLL_MANAGER",
  User: "USER",
  "HR Payroll User": "USER",
};

/**
 * What each role is for, in one line - shown on Settings. Mirrors
 * ROLE_DESCRIPTIONS in backend/app/core/permissions.py.
 */
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  Admin:
    "Unlimited access. Full system control, enterprise management, audit logs, and global oversight.",
  "HR Manager":
    "People, Talent & Operations. Manages employees, recruitment pipeline, onboarding, attendance and leave approvals.",
  "HR Payroll Manager":
    "Compensation & Payroll. Manages payruns, salary structures, tax rules, deductions, and payslip distribution.",
  User:
    "Employee Self-Service. Personal workplace portal, attendance clock-in, leave requests, payslips, and documents.",
  "HR Payroll User":
    "Employee Self-Service. Personal workplace portal, attendance clock-in, leave requests, payslips, and documents.",
};

/** Descending authority - used to order role groupings consistently. */
export const ROLE_ORDER: Role[] = [
  "Admin",
  "HR Manager",
  "HR Payroll Manager",
  "User",
];

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  /** null = no assigned role; self-service baseline only. */
  role: Role | null;
  roleCode: RoleCode | null;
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

export interface DepartmentItem {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  manager_id?: string | null;
  manager_name?: string | null;
  employee_count: number;
}

export interface DesignationItem {
  id: string;
  title: string;
  code: string;
  department_id?: string | null;
  department_name?: string | null;
  level?: string | null;
  employee_count: number;
}

export interface LocationItem {
  id: string;
  name: string;
  code: string;
  city?: string | null;
  state?: string | null;
  country: string;
  is_headquarters: boolean;
  employee_count: number;
}

export interface RecruitmentJobItem {
  id: string;
  title: string;
  department: string;
  location?: string | null;
  employment_type: string;
  openings: number;
  status: "DRAFT" | "OPEN" | "ON_HOLD" | "CLOSED";
  description?: string | null;
  created_at: string;
  candidates_count: number;
}

export interface CandidateItem {
  id: string;
  job_id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  stage: "APPLIED" | "SCREENING" | "INTERVIEW" | "OFFERED" | "HIRED" | "REJECTED";
  rating?: number | null;
  notes?: string | null;
  created_at: string;
}

export interface OnboardingTaskItem {
  id: string;
  employee_id: string;
  employee_name?: string | null;
  title: string;
  category: string;
  due_date?: string | null;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED";
  assigned_to_role?: string | null;
}

/** Mirrors DocumentRead in backend/app/routers/documents.py. */
export interface EmployeeDocumentItem {
  id: string;
  employee_id: string;
  employee_name?: string | null;
  document_type: string;
  /** The API field is `document_name`; `title` was never sent and read as undefined. */
  document_name: string;
  /** Storage key, not a URL - download through `/documents/{id}/file`. */
  file_url?: string | null;
  file_size_bytes?: number | null;
  /** False for metadata-only rows created before file storage existed. */
  has_file?: boolean;
  status: "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" | string;
  expiry_date?: string | null;
  notes?: string | null;
  created_at?: string | null;
}

/**
 * Mirrors NotificationRead in backend/app/routers/notifications.py.
 *
 * Served from the mail table - the same rows /me/mail returns, in
 * notification shape. The legacy `notifications` table has no producer and
 * is not read by anything.
 */
export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  /** Derived from the mail category; unknown categories fall back to ALERT. */
  type: "INFO" | "SUCCESS" | "WARNING" | "ALERT" | string;
  read: boolean;
  link_url?: string | null;
  created_at?: string | null;
}
