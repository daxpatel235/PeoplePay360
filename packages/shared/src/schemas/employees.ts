/**
 * Bodies for employees and contracts: create, edit, own-profile edit, terminate and status changes.
 * Status moves only through the lifecycle bodies; wages are decimal text turned into paise.
 *
 * Old `schemas/hr.py`. Pattern used by every domain file: a `…Fields` shape **without defaults**;
 * the create schema adds defaults, the update schema is `.partial()` of the fields. (zod keeps
 * `.default()` inside `.partial()`, so an update built from the create schema would silently
 * reset fields.)
 */
import { z } from "zod";
import { CONTRACT_STATUSES, EMPLOYEE_STATUSES, EMPLOYEE_TYPES, WAGE_TYPES } from "../enums.js";
import {
  bankAccountNumber,
  datesInOrder,
  email,
  id,
  ifsc,
  isoDate,
  optionalDate,
  optionalId,
  optionalText,
  pan,
  requiredText,
  rupees,
} from "./fields.js";

// ---------------------------------------------------------------------------
// Employees
// ---------------------------------------------------------------------------

/** Personal and contact fields: the only ones an employee may edit on their own profile. */
const personalFields = {
  phone: optionalText(40),
  dateOfBirth: optionalDate(),
  gender: optionalText(20),
  address: optionalText(255),
  city: optionalText(100),
  state: optionalText(100),
  country: optionalText(100),
  postalCode: optionalText(20),
};

const employeeFields = {
  firstName: requiredText(100),
  lastName: requiredText(100),
  email: email(),
  ...personalFields,
  hireDate: isoDate(),
  terminationDate: optionalDate(),
  department: requiredText(100),
  jobPosition: requiredText(150),
  employeeType: z.enum(EMPLOYEE_TYPES),
  status: z.enum(EMPLOYEE_STATUSES),
  managerId: optionalId(),
  bankName: optionalText(150),
  bankAccountNumber: bankAccountNumber(),
  bankAccountHolder: optionalText(200),
  /** IFSC. */
  bankIdentifier: ifsc(),
  /** PAN. */
  taxIdentifier: pan(),
  workingScheduleId: optionalId(),
};

const terminationAfterHire = {
  check: (e: { hireDate?: string; terminationDate?: string | null }) =>
    datesInOrder(e.hireDate, e.terminationDate),
  params: { path: ["terminationDate"], error: "Termination date can't be before the hire date." },
};

/**
 * Create. A former employee can be entered as TERMINATED, but then needs a termination date, and
 * only a TERMINATED employee may have one.
 */
export const employeeCreateSchema = z
  .strictObject({
    ...employeeFields,
    /** Generated when left empty. */
    employeeCode: optionalText(30),
    employeeType: employeeFields.employeeType.default("FULL_TIME"),
    status: employeeFields.status.default("ACTIVE"),
  })
  .refine(terminationAfterHire.check, terminationAfterHire.params)
  .refine((e) => (e.status === "TERMINATED") === Boolean(e.terminationDate), {
    path: ["terminationDate"],
    error: "A termination date goes with the Terminated status, and only with it.",
  });
export type EmployeeCreate = z.output<typeof employeeCreateSchema>;

/**
 * HR edit. `status` is not editable here: it moves through the status, terminate and reactivate
 * actions, so terminating can't skip closing contracts. The service re-checks the date order
 * against the stored record.
 */
export const employeeUpdateSchema = z
  .strictObject(employeeFields)
  .omit({ status: true })
  .partial()
  .refine(terminationAfterHire.check, terminationAfterHire.params);
export type EmployeeUpdate = z.output<typeof employeeUpdateSchema>;

/** Self-service edit: employment, bank and tax fields stay HR-controlled. */
export const ownProfileUpdateSchema = z.strictObject(personalFields).partial();
export type OwnProfileUpdate = z.output<typeof ownProfileUpdateSchema>;

/** Terminate: also closes any active contract on that date. */
export const employeeTerminateSchema = z.strictObject({
  /** Defaults to today (local time). */
  terminationDate: isoDate().optional(),
  reason: optionalText(255),
});
export type EmployeeTerminate = z.output<typeof employeeTerminateSchema>;

/** Status change. TERMINATED is refused here: use terminate, which also closes contracts. */
export const employeeStatusSchema = z.strictObject({
  status: z.enum(EMPLOYEE_STATUSES).exclude(["TERMINATED"], {
    error: "Choose Active, On leave or Inactive. Use Terminate to end employment.",
  }),
});
export type EmployeeStatusChange = z.output<typeof employeeStatusSchema>;

// ---------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------

const contractFields = {
  startDate: isoDate(),
  /** Empty = open-ended. */
  endDate: optionalDate(),
  /** Per month, year, hour or day, depending on `wageType`. */
  wage: rupees(),
  wageType: z.enum(WAGE_TYPES),
  department: optionalText(100),
  jobPosition: optionalText(150),
  employmentType: z.enum(EMPLOYEE_TYPES),
  salaryStructureId: optionalId(),
  workingScheduleId: optionalId(),
  status: z.enum(CONTRACT_STATUSES),
  terms: optionalText(10_000),
};

const contractDatesInOrder = {
  check: (c: { startDate?: string; endDate?: string | null }) =>
    datesInOrder(c.startDate, c.endDate),
  params: { path: ["endDate"], error: "End date can't be before the start date." },
};

export const contractCreateSchema = z
  .strictObject({
    ...contractFields,
    employeeId: id(),
    /** Generated when left empty. */
    contractNumber: optionalText(50),
    wageType: contractFields.wageType.default("MONTHLY"),
    employmentType: contractFields.employmentType.default("FULL_TIME"),
    status: contractFields.status.default("DRAFT"),
  })
  .refine(contractDatesInOrder.check, contractDatesInOrder.params);
export type ContractCreate = z.output<typeof contractCreateSchema>;

/** A contract can't move to another employee, so `employeeId` is not editable. */
export const contractUpdateSchema = z
  .strictObject(contractFields)
  .partial()
  .refine(contractDatesInOrder.check, contractDatesInOrder.params);
export type ContractUpdate = z.output<typeof contractUpdateSchema>;

export const contractTerminateSchema = z.strictObject({
  /** Defaults to today (local time). */
  endDate: isoDate().optional(),
  reason: optionalText(255),
});
export type ContractTerminate = z.output<typeof contractTerminateSchema>;
