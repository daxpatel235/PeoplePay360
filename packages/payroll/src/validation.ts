/**
 * Checks a computed payrun before it can be finalised (old `engines/validation.py`).
 * Structured results (code, severity, message, hint); ERROR and BLOCKER stop validation.
 *
 * Each check carries code, severity, title, message, entity and hint, so the UI can show an
 * actionable checklist. WARNING and INFO are shown but don't block.
 *
 * Pure: the caller supplies, per payslip, the live employee facts and the two database lookups
 * (overlapping ACTIVE contracts, a finalised payslip of another payrun over the same days).
 */
import { toRupeeString, paise, type PayslipStatus, type Severity } from "@peoplepay360/shared";
import type { PayrollWarning } from "./context.js";

export interface PayslipToValidate {
  id: string;
  employeeId: string;
  /** `null` when the employee row could not be loaded; the id is used as the label. */
  employeeName: string | null;
  /** Live value; `null` when the employee is missing (the bank check is then skipped). */
  employeeHasBankDetails: boolean | null;
  status: PayslipStatus;
  netSalaryPaise: number;
  grossSalaryPaise: number;
  contractId: string | null;
  warnings: readonly PayrollWarning[];
  /** The employee has two ACTIVE contracts that overlap (`detectOverlaps(...).length > 0`). */
  hasOverlappingContracts: boolean;
  /** Reference of another VALIDATED/PAID payslip of this employee overlapping this period, if any. */
  overlappingFinalizedReference: string | null;
}

export interface ValidationCheck {
  code: string;
  severity: Severity;
  title: string;
  message: string;
  entityType: "Payslip" | "Employee" | null;
  entityId: string | null;
  resolutionHint: string | null;
}

export interface ValidationReport {
  checks: ValidationCheck[];
  errorCount: number;
  warningCount: number;
  canValidate: boolean;
}

/** Already reported with their full severity, so not repeated as plain warnings. */
const REPORTED_SEPARATELY = new Set([
  "MISSING_BANK_DETAILS",
  "NEGATIVE_NET_SALARY",
  "ZERO_GROSS_SALARY",
]);

function check(
  code: string,
  severity: Severity,
  title: string,
  message: string,
  entityType: ValidationCheck["entityType"] = null,
  entityId: string | null = null,
  resolutionHint: string | null = null,
): ValidationCheck {
  return { code, severity, title, message, entityType, entityId, resolutionHint };
}

function report(checks: ValidationCheck[]): ValidationReport {
  const errorCount = checks.filter(
    (c) => c.severity === "ERROR" || c.severity === "BLOCKER",
  ).length;
  const warningCount = checks.filter((c) => c.severity === "WARNING").length;
  return { checks, errorCount, warningCount, canValidate: errorCount === 0 };
}

function checkPayslip(slip: PayslipToValidate, checks: ValidationCheck[]): void {
  const label = slip.employeeName ?? slip.employeeId;

  if (slip.netSalaryPaise < 0) {
    checks.push(
      check(
        "NEGATIVE_NET_SALARY",
        "BLOCKER",
        "Negative net salary",
        `${label}'s payslip has a negative net salary (${toRupeeString(paise(slip.netSalaryPaise))}).`,
        "Payslip",
        slip.id,
        "Review deductions and salary rules for this employee.",
      ),
    );
  }
  if (slip.grossSalaryPaise <= 0) {
    checks.push(
      check(
        "ZERO_GROSS_SALARY",
        "ERROR",
        "Zero gross salary",
        `${label}'s payslip has zero or negative gross salary.`,
        "Payslip",
        slip.id,
        "Confirm the contract wage and salary structure are correct.",
      ),
    );
  }
  if (slip.employeeHasBankDetails === false) {
    checks.push(
      check(
        "MISSING_BANK_DETAILS",
        "BLOCKER",
        "Missing bank details",
        `${label} has no bank account on file; payment cannot be disbursed.`,
        "Employee",
        slip.employeeId,
        "Add bank account number and IFSC/routing code to the employee record.",
      ),
    );
  }
  for (const warning of slip.warnings) {
    if (REPORTED_SEPARATELY.has(warning.code)) continue;
    checks.push(
      check(
        warning.code || "PAYROLL_WARNING",
        "WARNING",
        "Calculation warning",
        `${label}: ${warning.message || warning.code}`,
        "Payslip",
        slip.id,
      ),
    );
  }
  if (slip.contractId !== null && slip.hasOverlappingContracts) {
    checks.push(
      check(
        "CONCURRENT_CONTRACTS",
        "ERROR",
        "Overlapping contracts",
        `${label} has overlapping active contracts on file.`,
        "Employee",
        slip.employeeId,
        "Resolve the contract overlap in the Contracts module.",
      ),
    );
  }
}

export function validatePayrun(payslips: readonly PayslipToValidate[]): ValidationReport {
  const active = payslips.filter((s) => s.status !== "CANCELLED");
  if (active.length === 0) {
    return report([
      check(
        "NO_PAYSLIPS",
        "BLOCKER",
        "No payslips generated",
        "This payrun has no active payslips. Compute it before validating.",
        null,
        null,
        "Run 'Compute' on the payrun first.",
      ),
    ]);
  }

  const checks: ValidationCheck[] = [];
  const seen = new Set<string>();
  for (const slip of active) {
    checkPayslip(slip, checks);
    if (seen.has(slip.employeeId)) {
      checks.push(
        check(
          "DUPLICATE_EMPLOYEE_IN_PAYRUN",
          "BLOCKER",
          "Duplicate payslip",
          "Employee appears more than once in this payrun.",
          "Employee",
          slip.employeeId,
          "Remove the duplicate payslip before validating.",
        ),
      );
    }
    seen.add(slip.employeeId);
  }

  for (const slip of active) {
    if (slip.overlappingFinalizedReference === null) continue;
    checks.push(
      check(
        "OVERLAPPING_FINALIZED_PAYSLIP",
        "BLOCKER",
        "Overlapping finalized payslip",
        `${slip.employeeName ?? slip.employeeId} already has a finalized payslip ` +
          `(${slip.overlappingFinalizedReference}) covering an overlapping period.`,
        "Payslip",
        slip.id,
        "Remove this payslip or adjust the payrun period.",
      ),
    );
  }
  return report(checks);
}
