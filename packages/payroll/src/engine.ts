/**
 * The payroll engine (old `engines/payroll.py`): runs a salary structure's active rules in order.
 * Fixed, percentage and formula rules, line explanations and totals; no salary knowledge of its own.
 *
 * Rules run in `sequence` order, so editing a rule in the UI really changes future payroll. Every
 * line records how it was produced, and the result is snapshotted onto the payslip so later rule
 * edits never rewrite history.
 *
 * Money leaves this module as integer paise, rounded half-up once per line.
 */
import {
  milliPercent,
  paise,
  toPercentString,
  toRupeeString,
  type ComputationType,
  type RuleCategory,
} from "@peoplepay360/shared";
import { evaluateFormula } from "./formula/index.js";
import { FormulaError, InvalidSalaryRuleError } from "./errors.js";
import { builtinVariables, type CalculationContext, type PayrollWarning } from "./context.js";
import { fromPaise, fromScaled, toPaiseHalfUp, ZERO, type Dec } from "./decimal.js";

export interface SalaryRuleInput {
  id: string | null;
  code: string;
  name: string;
  category: RuleCategory;
  sequence: number;
  computationType: ComputationType;
  amountPaise: number | null;
  percentageMilli: number | null;
  percentageBase: string | null;
  formula: string | null;
  active: boolean;
  isArchived: boolean;
  contributesToGross: boolean;
}

export interface SalaryStructureInput {
  code: string;
  /** Every rule of the structure, inactive and archived ones included. */
  rules: readonly SalaryRuleInput[];
}

export interface CalculatedLine {
  ruleId: string | null;
  code: string;
  name: string;
  category: RuleCategory;
  sequence: number;
  computationType: ComputationType;
  /** PERCENTAGE rules: the base, rounded half-up to paise. */
  basePaise: number | null;
  percentageMilli: number | null;
  formula: string | null;
  amountPaise: number;
  explanation: string;
}

export interface PayrollResult {
  lines: CalculatedLine[];
  basicPaise: number;
  grossPaise: number;
  totalAllowancesPaise: number;
  totalDeductionsPaise: number;
  netPaise: number;
  warnings: PayrollWarning[];
}

const rupees = (amount: number): string => toRupeeString(paise(amount));

/** "12.500" → "12.5", "40.000" → "40": how the rate was typed, for explanations. */
const percentText = (milli: number): string =>
  toPercentString(milliPercent(milli)).replace(/\.?0+$/, "");

/** Values produced by earlier rules (lower-cased code → amount), plus basic/gross/net. */
type Computed = Map<string, Dec>;

function variablesFor(
  builtins: Map<string, Dec>,
  computed: Computed,
  runningGross: Dec,
  runningDeductions: Dec,
): Map<string, Dec> {
  const vars = new Map(builtins);
  // Rule outputs never replace a built-in (a rule may not use one as its code either).
  for (const [key, value] of computed) if (!vars.has(key)) vars.set(key, value);
  for (const key of ["basic", "gross", "net"]) if (!vars.has(key)) vars.set(key, ZERO);
  vars.set("gross", computed.get("gross") ?? runningGross);
  vars.set("total_deductions", runningDeductions);
  return vars;
}

function evaluateRule(
  rule: SalaryRuleInput,
  vars: Map<string, Dec>,
  warnings: PayrollWarning[],
): CalculatedLine {
  let amount: Dec;
  let explanation: string;
  let basePaise: number | null = null;
  let percentageMilli: number | null = null;

  switch (rule.computationType) {
    case "FIXED": {
      if (rule.amountPaise === null) {
        throw new InvalidSalaryRuleError(
          `Rule '${rule.code}' is FIXED but has no amount configured.`,
        );
      }
      amount = fromPaise(rule.amountPaise);
      explanation = `Fixed amount of ${rupees(toPaiseHalfUp(amount))}.`;
      break;
    }
    case "PERCENTAGE": {
      if (rule.percentageMilli === null) {
        throw new InvalidSalaryRuleError(
          `Rule '${rule.code}' is PERCENTAGE but has no percentage configured.`,
        );
      }
      const baseName = (rule.percentageBase || "basic").toLowerCase();
      const base = vars.get(baseName);
      if (base === undefined) {
        throw new InvalidSalaryRuleError(
          `Rule '${rule.code}' references unknown base '${baseName}'.`,
          {
            available: [...vars.keys()].sort(),
          },
        );
      }
      const percentage = fromScaled(rule.percentageMilli, 3);
      amount = base.times(percentage).div(100);
      basePaise = toPaiseHalfUp(base);
      percentageMilli = rule.percentageMilli;
      explanation =
        `${percentText(rule.percentageMilli)}% of ${baseName} (${rupees(basePaise)}) ` +
        `= ${rupees(toPaiseHalfUp(amount))}.`;
      break;
    }
    case "FORMULA": {
      if (!rule.formula) {
        throw new InvalidSalaryRuleError(
          `Rule '${rule.code}' is FORMULA but has no formula configured.`,
        );
      }
      amount = evaluateFormula(rule.formula, vars);
      if (!amount.isFinite()) {
        // e.g. `x ** -1` with x = 0. The old app crashed here (a 500 in the middle of the payrun).
        throw new FormulaError(
          `Rule '${rule.code}' produced a value that is not a finite number (${amount.toString()}).`,
        );
      }
      explanation = `Formula \`${rule.formula}\` evaluated to ${rupees(toPaiseHalfUp(amount))}.`;
      break;
    }
  }
  let amountPaise = toPaiseHalfUp(amount);

  // Deductions and contributions are positive magnitudes. A negative result means "below the
  // threshold, nothing to deduct": use 0 and flag it (never abs(), which once turned −1,000 into
  // a 1,000 deduction).
  if ((rule.category === "DEDUCTION" || rule.category === "CONTRIBUTION") && amountPaise < 0) {
    warnings.push({
      code: "NEGATIVE_DEDUCTION_CLAMPED",
      message:
        `Rule '${rule.code}' evaluated to ${rupees(amountPaise)}; a deduction cannot be negative, ` +
        "so 0 was used. Wrap the formula in max(..., 0) if that is intended.",
    });
    amountPaise = 0;
    explanation += " Negative result treated as 0.";
  }

  return {
    ruleId: rule.id,
    code: rule.code,
    name: rule.name,
    category: rule.category,
    sequence: rule.sequence,
    computationType: rule.computationType,
    basePaise,
    percentageMilli,
    formula: rule.formula,
    amountPaise,
    explanation,
  };
}

/** Runs the structure's active rules against the context. Throws `InvalidSalaryRuleError` / `FormulaError`. */
export function calculatePayroll(
  context: CalculationContext,
  structure: SalaryStructureInput,
): PayrollResult {
  // Stable sort: equal sequences keep the given order. Archived rules never run, even if a
  // later toggle left them `active` (the old app would have applied such a rule).
  const rules = structure.rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => rule.active && !rule.isArchived)
    .sort((a, b) => a.rule.sequence - b.rule.sequence || a.index - b.index)
    .map(({ rule }) => rule);
  if (rules.length === 0) {
    throw new InvalidSalaryRuleError(`Salary structure '${structure.code}' has no active rules.`);
  }

  // Every rule code (inactive ones too) starts at 0, so a formula that mentions a deactivated
  // rule (GROSS still adding TRANSPORT) evaluates it as 0 instead of failing the payrun.
  const computed: Computed = new Map();
  for (const rule of structure.rules) {
    const key = rule.code.toLowerCase();
    if (!computed.has(key)) computed.set(key, ZERO);
  }

  const builtins = builtinVariables(context);
  const warnings: PayrollWarning[] = [...context.warnings];
  const lines: CalculatedLine[] = [];
  let basicPaise = 0;
  let runningGross = ZERO;
  let runningDeductions = ZERO;
  let runningAllowances = ZERO;

  for (const rule of rules) {
    const vars = variablesFor(builtins, computed, runningGross, runningDeductions);
    const line = evaluateRule(rule, vars, warnings);
    lines.push(line);

    const amount = fromPaise(line.amountPaise);
    computed.set(rule.code.toLowerCase(), amount);

    switch (rule.category) {
      case "BASIC":
        basicPaise = line.amountPaise;
        computed.set("basic", amount);
        break;
      case "ALLOWANCE":
        // Kept from the old app: counted even when it doesn't add to gross (OLD_APP_MAP §9.1).
        runningAllowances = runningAllowances.plus(amount);
        break;
      case "GROSS":
        runningGross = amount;
        computed.set("gross", amount);
        break;
      case "DEDUCTION":
      case "CONTRIBUTION":
        // Kept from the old app: CONTRIBUTION lines reduce net like deductions (OLD_APP_MAP §9).
        runningDeductions = runningDeductions.plus(amount);
        break;
      case "NET":
        computed.set("net", amount);
        break;
    }

    if (rule.contributesToGross && (rule.category === "BASIC" || rule.category === "ALLOWANCE")) {
      runningGross = runningGross.plus(amount);
      computed.set("gross", runningGross);
    }
  }

  const totalAllowancesPaise = toPaiseHalfUp(runningAllowances);
  const totalDeductionsPaise = toPaiseHalfUp(runningDeductions);
  const grossLine = lines.findLast((l) => l.category === "GROSS");
  const grossPaise = grossLine ? grossLine.amountPaise : toPaiseHalfUp(runningGross);
  const netLine = lines.findLast((l) => l.category === "NET");
  const netPaise = netLine ? netLine.amountPaise : grossPaise - totalDeductionsPaise;

  if (netPaise < 0) {
    warnings.push({
      code: "NEGATIVE_NET_SALARY",
      message: `Net salary is negative (${rupees(netPaise)}).`,
    });
  }
  if (grossPaise <= 0) {
    warnings.push({ code: "ZERO_GROSS_SALARY", message: "Gross salary computed as zero or less." });
  }

  return {
    lines,
    basicPaise,
    grossPaise,
    totalAllowancesPaise,
    totalDeductionsPaise,
    netPaise,
    warnings,
  };
}
