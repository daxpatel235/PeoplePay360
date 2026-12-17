/**
 * Bodies for time-off types, allocations, requests (HR and self-service) and approve/refuse
 * decisions.
 * Amounts are hundredths; a refusal needs a reason. Old `schemas/hr.py` and `schemas/me.py`.
 */
import { z } from "zod";
import { TIME_OFF_UNITS } from "../enums.js";
import {
  datesInOrder,
  daysBetween,
  id,
  isoDate,
  optionalDate,
  optionalText,
  quantity,
  requiredText,
} from "./fields.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const typeFields = {
  name: requiredText(120),
  unit: z.enum(TIME_OFF_UNITS),
  requiresAllocation: z.boolean(),
  requiresApproval: z.boolean(),
  payrollIntegration: z.boolean(),
  isPaid: z.boolean(),
  allowNegativeBalance: z.boolean(),
  active: z.boolean(),
  description: optionalText(1000),
};

export const timeOffTypeCreateSchema = z.strictObject({
  ...typeFields,
  code: requiredText(40),
  unit: typeFields.unit.default("DAYS"),
  requiresAllocation: typeFields.requiresAllocation.default(true),
  requiresApproval: typeFields.requiresApproval.default(true),
  payrollIntegration: typeFields.payrollIntegration.default(true),
  isPaid: typeFields.isPaid.default(true),
  allowNegativeBalance: typeFields.allowNegativeBalance.default(false),
  active: typeFields.active.default(true),
});
export type TimeOffTypeCreate = z.output<typeof timeOffTypeCreateSchema>;

export const timeOffTypeUpdateSchema = z.strictObject(typeFields).partial();
export type TimeOffTypeUpdate = z.output<typeof timeOffTypeUpdateSchema>;

// ---------------------------------------------------------------------------
// Allocations (leave balances)
// ---------------------------------------------------------------------------

const validityInOrder = {
  check: (a: { validityStart?: string; validityEnd?: string | null }) =>
    datesInOrder(a.validityStart, a.validityEnd),
  params: { path: ["validityEnd"], error: "The end can't be before the start." },
};

const allocationFields = {
  /** Days or hours (per the type's unit). */
  allocatedAmount: quantity(),
  validityStart: isoDate(),
  validityEnd: optionalDate(),
  notes: optionalText(1000),
};

export const allocationCreateSchema = z
  .strictObject({ ...allocationFields, employeeId: id(), timeOffTypeId: id() })
  .refine(validityInOrder.check, validityInOrder.params);
export type AllocationCreate = z.output<typeof allocationCreateSchema>;

/**
 * Not editable here: the taken amount (moves only through leave approval) and the status
 * (moves only through cancel/reinstate, which check that no leave was drawn from it).
 */
export const allocationUpdateSchema = z
  .strictObject(allocationFields)
  .partial()
  .refine(validityInOrder.check, validityInOrder.params);
export type AllocationUpdate = z.output<typeof allocationUpdateSchema>;

// ---------------------------------------------------------------------------
// Requests and decisions
// ---------------------------------------------------------------------------

/** A single request may span at most this many days (old `timeoff_service.py`). */
export const TIME_OFF_MAX_SPAN_DAYS = 366;

/** The duration is computed by the server from the working schedule, never sent by the client. */
const requestFields = {
  timeOffTypeId: id(),
  startDate: isoDate(),
  endDate: isoDate(),
  reason: optionalText(1000),
};

function checkRequestDates(r: { startDate: string; endDate: string }, ctx: z.RefinementCtx): void {
  if (!datesInOrder(r.startDate, r.endDate)) {
    ctx.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "End date can't be before the start date.",
    });
  } else if (daysBetween(r.startDate, r.endDate) > TIME_OFF_MAX_SPAN_DAYS) {
    ctx.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "A single request can't span more than a year.",
    });
  }
}

/** Self-service: always for the caller's own employee record, so there is no `employeeId`. */
export const myTimeOffRequestSchema = z.strictObject(requestFields).superRefine(checkRequestDates);
export type MyTimeOffRequest = z.output<typeof myTimeOffRequestSchema>;

/** HR files a request on an employee's behalf. */
export const timeOffRequestCreateSchema = z
  .strictObject({ ...requestFields, employeeId: id() })
  .superRefine(checkRequestDates);
export type TimeOffRequestCreate = z.output<typeof timeOffRequestCreateSchema>;

export const timeOffApproveSchema = z.strictObject({
  reason: optionalText(1000),
});
export type TimeOffApprove = z.output<typeof timeOffApproveSchema>;

/** Refusing must say why; the reason is mailed to the employee. */
export const timeOffRefuseSchema = z.strictObject({
  reason: requiredText(1000),
});
export type TimeOffRefuse = z.output<typeof timeOffRefuseSchema>;
