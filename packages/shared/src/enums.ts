/**
 * Domain enumerations shared by the UI, the API and the database CHECK constraints.
 * Roles, employee/contract/attendance/leave/payroll statuses, document types and more.
 *
 * Values match the old Python app (`models/enums.py`) so golden data and seeds port 1:1.
 * One deliberate exception: document types and statuses, where the old app disagreed with itself
 * (see `DOCUMENT_STATUSES`).
 */

/**
 * Roles, highest authority first. There is no EMPLOYEE role: every logged-in user gets the
 * self-service baseline. HR_MANAGER owns people, HR_PAYROLL_MANAGER owns money, and neither
 * overlaps the other. Only ADMIN spans both.
 */
export const ROLE_NAMES = [
  "ADMIN",
  "HR_MANAGER",
  "HR_PAYROLL_MANAGER",
  "HR_PAYROLL_USER",
  "USER",
] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const EMPLOYEE_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"] as const;
export type EmployeeType = (typeof EMPLOYEE_TYPES)[number];

export const EMPLOYEE_STATUSES = ["ACTIVE", "INACTIVE", "ON_LEAVE", "TERMINATED"] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const CONTRACT_STATUSES = ["DRAFT", "ACTIVE", "EXPIRED", "TERMINATED", "CANCELLED"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const WAGE_TYPES = ["MONTHLY", "ANNUAL", "HOURLY", "DAILY"] as const;
export type WageType = (typeof WAGE_TYPES)[number];

export const SCHEDULE_TYPES = ["FIXED", "FLEXIBLE", "SHIFT_BASED", "REMOTE"] as const;
export type ScheduleType = (typeof SCHEDULE_TYPES)[number];

export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "LATE",
  "ABSENT",
  "HALF_DAY",
  "OVERTIME",
  "MISSING_CHECKOUT",
  "CORRECTED",
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const TIME_OFF_UNITS = ["DAYS", "HOURS"] as const;
export type TimeOffUnit = (typeof TIME_OFF_UNITS)[number];

export const TIME_OFF_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "APPROVED",
  "REFUSED",
  "CANCELLED",
] as const;
export type TimeOffStatus = (typeof TIME_OFF_STATUSES)[number];

export const ALLOCATION_STATUSES = ["DRAFT", "CONFIRMED", "EXPIRED", "CANCELLED"] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

export const RULE_CATEGORIES = [
  "BASIC",
  "ALLOWANCE",
  "GROSS",
  "DEDUCTION",
  "CONTRIBUTION",
  "NET",
] as const;
export type RuleCategory = (typeof RULE_CATEGORIES)[number];

export const COMPUTATION_TYPES = ["FIXED", "PERCENTAGE", "FORMULA"] as const;
export type ComputationType = (typeof COMPUTATION_TYPES)[number];

/**
 * The lifecycle actually used: DRAFT → COMPUTED → VALIDATED → PAID (or CANCELLED).
 * The old app's unused legacy values (CALCULATING, UNDER_REVIEW, APPROVED, FINALIZED) are dropped.
 */
export const PAYRUN_STATUSES = ["DRAFT", "COMPUTED", "VALIDATED", "PAID", "CANCELLED"] as const;
export type PayrunStatus = (typeof PAYRUN_STATUSES)[number];

export const PAYSLIP_STATUSES = ["DRAFT", "COMPUTED", "VALIDATED", "PAID", "CANCELLED"] as const;
export type PayslipStatus = (typeof PAYSLIP_STATUSES)[number];

export const PAYMENT_STATUSES = ["PENDING", "PROCESSING", "PAID", "FAILED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = ["BANK_TRANSFER", "CHEQUE", "CASH", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const SEVERITIES = ["INFO", "WARNING", "ERROR", "BLOCKER"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const DOCUMENT_TYPES = [
  "ID_PROOF",
  "CONTRACT",
  "TAX_FORM",
  "RESUME",
  "CERTIFICATE",
  "OTHER",
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/**
 * The old model listed VERIFIED / PENDING_REVIEW / EXPIRED while its router and UI used
 * PENDING_VERIFICATION and REJECTED. One list now; an uploaded file starts in PENDING_REVIEW.
 */
export const DOCUMENT_STATUSES = ["PENDING_REVIEW", "VERIFIED", "REJECTED", "EXPIRED"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const NOTIFICATION_TYPES = ["ALERT", "LEAVE", "PAYROLL", "TASK"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const ONBOARDING_CATEGORIES = ["HR", "IT", "DOCUMENTATION", "TRAINING"] as const;
export type OnboardingCategory = (typeof ONBOARDING_CATEGORIES)[number];

/** New in this app: the old app stored free text and only ever used "OPEN". */
export const JOB_STATUSES = ["OPEN", "ON_HOLD", "CLOSED"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const CANDIDATE_STATUSES = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];
