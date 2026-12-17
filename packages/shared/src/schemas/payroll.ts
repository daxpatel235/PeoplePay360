/**
 * Bodies for salary structures and rules, payruns, payments and the payroll simulator.
 * The save-time salary-rule checks moved here from the old `salary_structure_service.py`.
 *
 * Old `schemas/payroll.py`. Formula *syntax* is checked by the formula parser in `packages/payroll`.
 */
import { z } from "zod";
import {
  COMPUTATION_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  RULE_CATEGORIES,
  type ComputationType,
} from "../enums.js";
import { FORMULA_MAX_LENGTH } from "../payroll-names.js";
import {
  datesInOrder,
  id,
  isoDate,
  optionalDate,
  optionalId,
  optionalText,
  percent,
  requiredText,
  ruleCode,
  rupees,
  variableName,
} from "./fields.js";

// ---------------------------------------------------------------------------
// Salary rules
// ---------------------------------------------------------------------------

const isMissing = (value: unknown) => value === null || value === undefined;

export interface RuleProblem {
  path: string;
  message: string;
}

/**
 * What a rule needs for its computation type. Run on the create body here, and by the server on
 * the merged record after an update (an update may change only some of these fields).
 */
export function salaryRuleProblems(rule: {
  computationType: ComputationType;
  amount?: number | null;
  percentage?: number | null;
  percentageBase?: string | null;
  formula?: string | null;
}): RuleProblem[] {
  switch (rule.computationType) {
    case "FIXED":
      return isMissing(rule.amount)
        ? [{ path: "amount", message: "A fixed rule needs an amount." }]
        : [];
    case "PERCENTAGE": {
      const problems: RuleProblem[] = [];
      if (isMissing(rule.percentage)) {
        problems.push({ path: "percentage", message: "A percentage rule needs a percentage." });
      }
      if (!rule.percentageBase) {
        problems.push({
          path: "percentageBase",
          message: "Name the value it is a percentage of, e.g. basic.",
        });
      }
      return problems;
    }
    case "FORMULA":
      return rule.formula ? [] : [{ path: "formula", message: "A formula rule needs a formula." }];
  }
}

const ruleFields = {
  name: requiredText(150),
  category: z.enum(RULE_CATEGORIES),
  /** Execution order, lowest first. */
  sequence: z
    .number()
    .int({ error: "Whole numbers only." })
    .min(0, { error: "Must not be negative." })
    .max(1_000_000),
  computationType: z.enum(COMPUTATION_TYPES),
  /** FIXED: the amount in rupees. */
  amount: rupees().nullable().optional(),
  /** PERCENTAGE: e.g. "12" for 12 %. */
  percentage: percent().nullable().optional(),
  /** PERCENTAGE: the variable it applies to, e.g. `basic`. */
  percentageBase: variableName().nullable().optional(),
  /** FORMULA: an expression such as `basic * 0.4`. */
  formula: optionalText(FORMULA_MAX_LENGTH),
  active: z.boolean(),
  description: optionalText(1000),
  taxable: z.boolean(),
  contributesToGross: z.boolean(),
  contributesToNet: z.boolean(),
};

export const salaryRuleCreateSchema = z
  .strictObject({
    ...ruleFields,
    code: ruleCode(),
    active: ruleFields.active.default(true),
    taxable: ruleFields.taxable.default(true),
    contributesToGross: ruleFields.contributesToGross.default(true),
    contributesToNet: ruleFields.contributesToNet.default(true),
  })
  .superRefine((rule, ctx) => {
    for (const problem of salaryRuleProblems(rule)) {
      ctx.addIssue({ code: "custom", path: [problem.path], message: problem.message });
    }
  });
export type SalaryRuleCreate = z.output<typeof salaryRuleCreateSchema>;

/** The code is fixed once created (payslip lines and formulas refer to it). */
export const salaryRuleUpdateSchema = z.strictObject(ruleFields).partial();
export type SalaryRuleUpdate = z.output<typeof salaryRuleUpdateSchema>;

/** New execution order for a structure's rules, applied atomically. */
export const salaryRuleReorderSchema = z.strictObject({
  items: z
    .array(z.strictObject({ ruleId: id(), sequence: ruleFields.sequence }))
    .min(1, { error: "Nothing to reorder." })
    .refine((items) => new Set(items.map((i) => i.ruleId)).size === items.length, {
      error: "Each rule may appear only once.",
    }),
});
export type SalaryRuleReorder = z.output<typeof salaryRuleReorderSchema>;

// ---------------------------------------------------------------------------
// Salary structures
// ---------------------------------------------------------------------------

const structureFields = {
  name: requiredText(150),
  description: optionalText(1000),
  /** The app is India-only; money formatting assumes rupees. */
  currency: z.literal("INR", { error: "Only INR is supported." }),
  active: z.boolean(),
};

export const salaryStructureCreateSchema = z.strictObject({
  ...structureFields,
  code: requiredText(50),
  currency: structureFields.currency.default("INR"),
  active: structureFields.active.default(true),
  rules: z
    .array(salaryRuleCreateSchema)
    .default([])
    .refine((rules) => new Set(rules.map((r) => r.code)).size === rules.length, {
      error: "Two rules have the same code.",
    }),
});
export type SalaryStructureCreate = z.output<typeof salaryStructureCreateSchema>;

export const salaryStructureUpdateSchema = z.strictObject(structureFields).partial();
export type SalaryStructureUpdate = z.output<typeof salaryStructureUpdateSchema>;

// ---------------------------------------------------------------------------
// Payruns and payments
// ---------------------------------------------------------------------------

const periodInOrder = {
  check: (p: { periodStart: string; periodEnd: string }) =>
    datesInOrder(p.periodStart, p.periodEnd),
  params: { path: ["periodEnd"], error: "The period can't end before it starts." },
};

const uniqueIds = z
  .array(id())
  .min(1, { error: "Choose at least one employee." })
  .refine((ids) => new Set(ids).size === ids.length, { error: "An employee is listed twice." });

export const payrunCreateSchema = z
  .strictObject({
    name: requiredText(150),
    salaryStructureId: id(),
    periodStart: isoDate(),
    periodEnd: isoDate(),
    /** Restrict the run to these employees. Omit to include every eligible active employee. */
    employeeIds: uniqueIds.optional(),
  })
  .refine(periodInOrder.check, periodInOrder.params);
export type PayrunCreate = z.output<typeof payrunCreateSchema>;

export const markPaidSchema = z.strictObject({
  /** Defaults to today (local time). */
  paymentDate: isoDate().optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).default("BANK_TRANSFER"),
  transactionReference: optionalText(100),
});
export type MarkPaid = z.output<typeof markPaidSchema>;

/** Settlement outcome only: amount, employee and payslip always match the payslip that produced it. */
export const paymentUpdateSchema = z
  .strictObject({
    status: z.enum(PAYMENT_STATUSES),
    paymentDate: optionalDate(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    transactionReference: optionalText(100),
    notes: optionalText(1000),
  })
  .partial();
export type PaymentUpdate = z.output<typeof paymentUpdateSchema>;

/** What-if payroll. Never writes a payslip or touches a payrun. */
export const simulateSchema = z
  .strictObject({
    employeeId: id(),
    periodStart: isoDate(),
    periodEnd: isoDate(),
    /** Hypothetical monthly wage; empty uses the contract's. */
    overrideWage: rupees().nullable().optional(),
    /** Hypothetical structure; empty uses the resolved one. */
    overrideStructureId: optionalId(),
    /** Rule code → hypothetical fixed amount, for this simulation only. */
    overrideRuleAmounts: z.record(ruleCode(), rupees()).optional(),
  })
  .refine(periodInOrder.check, periodInOrder.params);
export type Simulate = z.output<typeof simulateSchema>;
