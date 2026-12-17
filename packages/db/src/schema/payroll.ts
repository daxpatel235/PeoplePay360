/**
 * Payroll tables: salary structures and rules, payruns, payslips and their lines.
 * Also payments and email delivery logs. Money in paise; one live payslip per employee and period.
 */
import {
  COMPUTATION_TYPES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYRUN_STATUSES,
  PAYSLIP_STATUSES,
  RULE_CATEGORIES,
  type ComputationType,
  type PaymentMethod,
  type PaymentStatus,
  type PayrunStatus,
  type PayslipStatus,
  type RuleCategory,
} from "@peoplepay360/shared";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  archivable,
  bool,
  date,
  dateOrder,
  enumCheck,
  id,
  isoDate,
  nonNegative,
  organizationId,
  timestamp,
  timestamps,
  userRef,
} from "./columns.js";
import { contracts, employees } from "./hr.js";

/** JSON shapes are typed precisely in `packages/payroll`; the database only stores them. */
type JsonObject = Record<string, unknown>;

export const salaryStructures = sqliteTable(
  "salary_structures",
  {
    id: id(),
    organizationId: organizationId(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    description: text("description"),
    currency: text("currency").notNull().default("INR"),
    active: bool("active").notNull().default(true),
    ...archivable(),
    ...timestamps(),
  },
  (t) => [uniqueIndex("uq_salary_structures_org_code").on(t.organizationId, t.code)],
);

/** One configurable salary component. Scoped through its structure. */
export const salaryRules = sqliteTable(
  "salary_rules",
  {
    id: id(),
    salaryStructureId: text("salary_structure_id")
      .notNull()
      .references(() => salaryStructures.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    code: text("code").notNull(),
    category: text("category").$type<RuleCategory>().notNull(),
    sequence: integer("sequence").notNull(),
    computationType: text("computation_type").$type<ComputationType>().notNull(),
    /** FIXED rules. */
    amountPaise: integer("amount_paise"),
    /** PERCENTAGE rules, in thousandths of a percent. */
    percentageMilli: integer("percentage_milli"),
    /** Variable the percentage applies to, e.g. "basic". */
    percentageBase: text("percentage_base"),
    /** FORMULA rules: untrusted text, evaluated only by the safe evaluator. */
    formula: text("formula"),
    active: bool("active").notNull().default(true),
    description: text("description"),
    taxable: bool("taxable").notNull().default(true),
    contributesToGross: bool("contributes_to_gross").notNull().default(true),
    contributesToNet: bool("contributes_to_net").notNull().default(true),
    ...archivable(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("uq_salary_rules_structure_code").on(t.salaryStructureId, t.code),
    index("ix_salary_rules_structure_sequence").on(t.salaryStructureId, t.sequence),
    nonNegative("ck_salary_rules_sequence", "sequence"),
    enumCheck("ck_salary_rules_category", "category", RULE_CATEGORIES),
    enumCheck("ck_salary_rules_computation", "computation_type", COMPUTATION_TYPES),
  ],
);

export const payruns = sqliteTable(
  "payruns",
  {
    id: id(),
    organizationId: organizationId(),
    name: text("name").notNull(),
    reference: text("reference").notNull(),
    salaryStructureId: text("salary_structure_id")
      .notNull()
      .references(() => salaryStructures.id, { onDelete: "restrict" }),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    status: text("status").$type<PayrunStatus>().notNull().default("DRAFT"),
    employeeCount: integer("employee_count").notNull().default(0),
    totalGrossPaise: integer("total_gross_paise").notNull().default(0),
    totalDeductionsPaise: integer("total_deductions_paise").notNull().default(0),
    totalNetPaise: integer("total_net_paise").notNull().default(0),
    createdBy: userRef("created_by"),
    computedAt: timestamp("computed_at"),
    validatedAt: timestamp("validated_at"),
    validatedBy: userRef("validated_by"),
    paidAt: timestamp("paid_at"),
    paidBy: userRef("paid_by"),
    warnings: text("warnings", { mode: "json" }).$type<JsonObject[]>(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("uq_payruns_org_reference").on(t.organizationId, t.reference),
    index("ix_payruns_org_period").on(t.organizationId, t.periodStart, t.periodEnd),
    index("ix_payruns_org_status").on(t.organizationId, t.status),
    index("ix_payruns_structure").on(t.salaryStructureId),
    enumCheck("ck_payruns_status", "status", PAYRUN_STATUSES),
    isoDate("ck_payruns_period_start", "period_start"),
    isoDate("ck_payruns_period_end", "period_end"),
    dateOrder("ck_payruns_period_order", "period_start", "period_end"),
  ],
);

/** A payslip. `calculation_snapshot` is immutable: editing a rule never rewrites history. */
export const payslips = sqliteTable(
  "payslips",
  {
    id: id(),
    organizationId: organizationId(),
    reference: text("reference").notNull(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    payrunId: text("payrun_id").references(() => payruns.id, { onDelete: "restrict" }),
    contractId: text("contract_id").references(() => contracts.id, { onDelete: "restrict" }),
    salaryStructureId: text("salary_structure_id").references(() => salaryStructures.id, {
      onDelete: "restrict",
    }),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    workingDaysX100: integer("working_days_x100").notNull().default(0),
    workedDaysX100: integer("worked_days_x100").notNull().default(0),
    leaveDaysX100: integer("leave_days_x100").notNull().default(0),
    unpaidLeaveDaysX100: integer("unpaid_leave_days_x100").notNull().default(0),
    overtimeHoursX100: integer("overtime_hours_x100").notNull().default(0),
    basicSalaryPaise: integer("basic_salary_paise").notNull().default(0),
    grossSalaryPaise: integer("gross_salary_paise").notNull().default(0),
    totalAllowancesPaise: integer("total_allowances_paise").notNull().default(0),
    totalDeductionsPaise: integer("total_deductions_paise").notNull().default(0),
    /** May be negative; the payrun validator blocks it (NEGATIVE_NET_SALARY). */
    netSalaryPaise: integer("net_salary_paise").notNull().default(0),
    status: text("status").$type<PayslipStatus>().notNull().default("DRAFT"),
    calculationSnapshot: text("calculation_snapshot", { mode: "json" }).$type<JsonObject>(),
    warnings: text("warnings", { mode: "json" }).$type<JsonObject[]>(),
    validatedAt: timestamp("validated_at"),
    ...timestamps(),
  },
  (t) => [
    // One live payslip per employee and period. Cancelled slips stay as history and must not
    // block re-running a cancelled month.
    uniqueIndex("uq_payslips_employee_period_live")
      .on(t.employeeId, t.periodStart, t.periodEnd)
      .where(sql.raw(`"status" <> 'CANCELLED'`)),
    uniqueIndex("uq_payslips_org_reference").on(t.organizationId, t.reference),
    index("ix_payslips_employee_period").on(t.employeeId, t.periodStart),
    index("ix_payslips_payrun").on(t.payrunId),
    index("ix_payslips_org_period").on(t.organizationId, t.periodStart, t.periodEnd),
    index("ix_payslips_org_status").on(t.organizationId, t.status),
    index("ix_payslips_contract").on(t.contractId),
    index("ix_payslips_structure").on(t.salaryStructureId),
    enumCheck("ck_payslips_status", "status", PAYSLIP_STATUSES),
    isoDate("ck_payslips_period_start", "period_start"),
    isoDate("ck_payslips_period_end", "period_end"),
    dateOrder("ck_payslips_period_order", "period_start", "period_end"),
  ],
);

/** One computed component with the rule's name/code/formula snapshotted. Scoped through the payslip. */
export const payslipLines = sqliteTable(
  "payslip_lines",
  {
    id: id(),
    payslipId: text("payslip_id")
      .notNull()
      .references(() => payslips.id, { onDelete: "cascade" }),
    salaryRuleId: text("salary_rule_id").references(() => salaryRules.id, { onDelete: "set null" }),
    ruleNameSnapshot: text("rule_name_snapshot").notNull(),
    ruleCodeSnapshot: text("rule_code_snapshot").notNull(),
    category: text("category").$type<RuleCategory>().notNull(),
    sequence: integer("sequence").notNull(),
    basePaise: integer("base_paise"),
    percentageMilli: integer("percentage_milli"),
    amountPaise: integer("amount_paise").notNull(),
    computationTypeSnapshot: text("computation_type_snapshot").$type<ComputationType>().notNull(),
    formulaSnapshot: text("formula_snapshot"),
    explanation: text("explanation"),
    ...timestamps(),
  },
  (t) => [
    index("ix_payslip_lines_payslip_sequence").on(t.payslipId, t.sequence),
    index("ix_payslip_lines_rule").on(t.salaryRuleId),
    enumCheck("ck_payslip_lines_category", "category", RULE_CATEGORIES),
    enumCheck("ck_payslip_lines_computation", "computation_type_snapshot", COMPUTATION_TYPES),
  ],
);

/** Scoped through the payslip. */
export const payments = sqliteTable(
  "payments",
  {
    id: id(),
    payslipId: text("payslip_id")
      .notNull()
      .references(() => payslips.id, { onDelete: "restrict" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    amountPaise: integer("amount_paise").notNull(),
    paymentDate: date("payment_date"),
    paymentMethod: text("payment_method").$type<PaymentMethod>().notNull().default("BANK_TRANSFER"),
    transactionReference: text("transaction_reference"),
    status: text("status").$type<PaymentStatus>().notNull().default("PENDING"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [
    index("ix_payments_payslip").on(t.payslipId),
    index("ix_payments_employee").on(t.employeeId),
    index("ix_payments_status").on(t.status),
    enumCheck("ck_payments_method", "payment_method", PAYMENT_METHODS),
    enumCheck("ck_payments_status", "status", PAYMENT_STATUSES),
    isoDate("ck_payments_date", "payment_date"),
  ],
);

/** Payslip delivery attempts (works offline: SMTP is optional). Scoped through the payslip. */
export const emailDeliveryLogs = sqliteTable(
  "email_delivery_logs",
  {
    id: id(),
    payslipId: text("payslip_id").references(() => payslips.id, { onDelete: "set null" }),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    status: text("status").notNull(),
    mode: text("mode").notNull(),
    error: text("error"),
    sentAt: timestamp("sent_at"),
    ...timestamps(),
  },
  (t) => [index("ix_email_delivery_logs_payslip").on(t.payslipId)],
);
