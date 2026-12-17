/**
 * Errors raised by the payroll engine, each with a stable code from the old app and optional
 * details.
 * `FORMULA_ERROR`, `INVALID_SALARY_RULE`, `NO_APPLICABLE_CONTRACT`, `CONCURRENT_CONTRACTS`,
 * `VALIDATION_ERROR`.
 */

export type ErrorDetails = Record<string, unknown>;

export class PayrollError extends Error {
  override name = "PayrollError";
  readonly code: string;
  readonly details: ErrorDetails | undefined;

  constructor(code: string, message: string, details?: ErrorDetails) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

/** A formula is malformed, unsafe, or failed while evaluating (HTTP 422). */
export class FormulaError extends PayrollError {
  override name = "FormulaError";
  constructor(message: string, details?: ErrorDetails) {
    super("FORMULA_ERROR", message, details);
  }
}

/** A salary rule is misconfigured, e.g. FIXED without an amount (HTTP 422). */
export class InvalidSalaryRuleError extends PayrollError {
  override name = "InvalidSalaryRuleError";
  constructor(message: string, details?: ErrorDetails) {
    super("INVALID_SALARY_RULE", message, details);
  }
}

/** No payroll-eligible contract covers the period (HTTP 409). */
export class NoApplicableContractError extends PayrollError {
  override name = "NoApplicableContractError";
  constructor(message: string, details?: ErrorDetails) {
    super("NO_APPLICABLE_CONTRACT", message, details);
  }
}

/** Two ACTIVE contracts genuinely run at the same time in the period (HTTP 409). */
export class ConcurrentContractsError extends PayrollError {
  override name = "ConcurrentContractsError";
  constructor(message: string, details?: ErrorDetails) {
    super("CONCURRENT_CONTRACTS", message, details);
  }
}

/** A working-schedule day is impossible, e.g. it ends before it starts (HTTP 422). */
export class ScheduleError extends PayrollError {
  override name = "ScheduleError";
  constructor(message: string, details?: ErrorDetails) {
    super("VALIDATION_ERROR", message, details);
  }
}
