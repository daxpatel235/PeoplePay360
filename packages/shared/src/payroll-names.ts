/**
 * Names shared by salary-rule validation and the payroll engine: reserved variables and the
 * rule-code pattern.
 * Ported from the old `engines/context.py` and `services/salary_structure_service.py`.
 */

/**
 * Variables the payroll engine provides to formulas. A salary rule may not use one as its code
 * (lower-cased), or its output would collide with the real value. `basic`, `gross` and `net` are
 * deliberately absent: they are the canonical rule codes whose outputs formulas refer to by name.
 */
export const RESERVED_VARIABLES = [
  "contract_wage",
  "monthly_wage",
  "working_days",
  "worked_days",
  "attendance_hours",
  "overtime_hours",
  "present_days",
  "absent_days",
  "leave_days",
  "paid_leave_days",
  "unpaid_leave_days",
  "attendance_ratio",
  "total_deductions",
] as const;
export type ReservedVariable = (typeof RESERVED_VARIABLES)[number];

/** Rule codes become formula variables (lower-cased), so they must be identifiers. */
export const RULE_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/** A formula variable name: a built-in or a lower-cased rule code. */
export const VARIABLE_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;

/** Longest formula the evaluator accepts (old `engines/formula.py`). */
export const FORMULA_MAX_LENGTH = 500;

export function isReservedVariable(name: string): name is ReservedVariable {
  return (RESERVED_VARIABLES as readonly string[]).includes(name);
}
