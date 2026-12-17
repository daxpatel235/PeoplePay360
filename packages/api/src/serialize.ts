/**
 * Response shapes for records that several modules return (employees, contracts, payslip
 * summaries, archive stamps). Integers leave as decimal text through `format.ts`; dates stay
 * `YYYY-MM-DD`; timestamps go ISO. Also `tenthsPercent` for rates kept in tenths of a percent.
 */
import type { schema } from "@peoplepay360/db";
import { money, quantity, timestamp } from "./format.js";

type Employee = typeof schema.employees.$inferSelect;
type Contract = typeof schema.contracts.$inferSelect;
type Payslip = typeof schema.payslips.$inferSelect;

export const archiveOut = (r: {
  isArchived: boolean;
  archivedAt: Date | null;
  archivedBy: string | null;
  archiveReason: string | null;
}) => ({
  isArchived: r.isArchived,
  archivedAt: timestamp(r.archivedAt),
  archivedBy: r.archivedBy,
  archiveReason: r.archiveReason,
});

export const employeeOut = (e: Employee) => ({
  id: e.id,
  employeeCode: e.employeeCode,
  firstName: e.firstName,
  lastName: e.lastName,
  fullName: `${e.firstName} ${e.lastName}`,
  email: e.email,
  phone: e.phone,
  dateOfBirth: e.dateOfBirth,
  gender: e.gender,
  hireDate: e.hireDate,
  terminationDate: e.terminationDate,
  department: e.department,
  jobPosition: e.jobPosition,
  employeeType: e.employeeType,
  status: e.status,
  managerId: e.managerId,
  address: e.address,
  city: e.city,
  state: e.state,
  country: e.country,
  postalCode: e.postalCode,
  bankName: e.bankName,
  bankAccountNumber: e.bankAccountNumber,
  bankAccountHolder: e.bankAccountHolder,
  bankIdentifier: e.bankIdentifier,
  taxIdentifier: e.taxIdentifier,
  avatarUrl: e.avatarUrl,
  workingScheduleId: e.workingScheduleId,
  userId: e.userId,
  hasBankDetails: Boolean(e.bankAccountNumber && e.bankIdentifier),
  ...archiveOut(e),
  createdAt: timestamp(e.createdAt),
  updatedAt: timestamp(e.updatedAt),
});

export const contractOut = (c: Contract) => ({
  id: c.id,
  employeeId: c.employeeId,
  contractNumber: c.contractNumber,
  startDate: c.startDate,
  endDate: c.endDate,
  wage: money(c.wagePaise),
  wageType: c.wageType,
  department: c.department,
  jobPosition: c.jobPosition,
  employmentType: c.employmentType,
  salaryStructureId: c.salaryStructureId,
  workingScheduleId: c.workingScheduleId,
  status: c.status,
  terms: c.terms,
  ...archiveOut(c),
  createdAt: timestamp(c.createdAt),
  updatedAt: timestamp(c.updatedAt),
});

/** A payslip's headline figures (lists, history, overview). */
export const payslipSummaryOut = (p: Payslip) => ({
  id: p.id,
  reference: p.reference,
  employeeId: p.employeeId,
  payrunId: p.payrunId,
  contractId: p.contractId,
  salaryStructureId: p.salaryStructureId,
  periodStart: p.periodStart,
  periodEnd: p.periodEnd,
  workingDays: quantity(p.workingDaysX100),
  workedDays: quantity(p.workedDaysX100),
  basicSalary: money(p.basicSalaryPaise),
  grossSalary: money(p.grossSalaryPaise),
  totalAllowances: money(p.totalAllowancesPaise),
  totalDeductions: money(p.totalDeductionsPaise),
  netSalary: money(p.netSalaryPaise),
  status: p.status,
  validatedAt: timestamp(p.validatedAt),
});

/** Tenths of a percent → `"86.4"`. */
export function tenthsPercent(x10: number): string {
  const sign = x10 < 0 ? "-" : "";
  const a = Math.abs(x10);
  return `${sign}${Math.floor(a / 10)}.${a % 10}`;
}
