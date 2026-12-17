/**
 * Employee rules and queries: directory, create/edit checks and the lifecycle that replaces delete.
 * Terminate closes or cancels contracts; also the 360-degree overview and payroll history.
 *
 * Ported from the old `services/employee_service.py`. Every query is scoped to the caller's company.
 */
import { schema, type Db } from "@peoplepay360/db";
import { detectOverlaps } from "@peoplepay360/payroll";
import type {
  EmployeeCreate,
  EmployeeStatus,
  EmployeeType,
  EmployeeUpdate,
} from "@peoplepay360/shared";
import { and, asc, count, desc, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import { audit, changes } from "../audit.js";
import type { Scope } from "../context.js";
import { conflict, invalid, notFound } from "../errors.js";
import {
  archiveValues,
  assertArchivable,
  assertFree,
  assertRestorable,
  divHalfEven,
  likePattern,
  notId,
  paging,
  restoreValues,
  sameText,
  searchAny,
  where,
} from "./common.js";

const {
  employees,
  contracts,
  departments,
  designations,
  workingSchedules,
  attendance,
  timeOffRequests,
  timeOffAllocations,
  timeOffTypes,
  payslips,
  payments,
} = schema;

export type Employee = typeof employees.$inferSelect;

const SORTABLE = {
  employeeCode: employees.employeeCode,
  firstName: employees.firstName,
  lastName: employees.lastName,
  department: employees.department,
  hireDate: employees.hireDate,
  status: employees.status,
} as const;

export interface EmployeeQuery {
  page: number;
  pageSize: number;
  search?: string | undefined;
  sortBy?: string | undefined;
  sortOrder: "asc" | "desc";
  department?: string | undefined;
  status?: EmployeeStatus | undefined;
  employeeType?: EmployeeType | undefined;
  /** The Archived tab: archived employees only. Default: the live directory. */
  archived: boolean;
}

/** Payslips an employee counts as theirs: validated or paid, never a draft. */
const FINALIZED = ["VALIDATED", "PAID"] as const;

const fieldError = (path: string, message: string) =>
  invalid("Some fields need attention.", { fields: [{ path, message }] });

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

export function findEmployee(db: Db, organizationId: string, id: string): Employee {
  // Archived employees stay reachable by id: payslips, reports and the audit log link to them.
  const row = db
    .select()
    .from(employees)
    .where(and(eq(employees.id, id), eq(employees.organizationId, organizationId)))
    .get();
  if (!row) throw notFound("Employee");
  return row;
}

export function listEmployees(db: Db, organizationId: string, query: EmployeeQuery) {
  // "Asha Rao" matches the first and last name together, as well as each column on its own.
  const fullName = sql`${employees.firstName} || ' ' || ${employees.lastName}`;
  const search = query.search
    ? or(
        searchAny(query.search, [
          employees.firstName,
          employees.lastName,
          employees.email,
          employees.employeeCode,
          employees.jobPosition,
        ]),
        sql`${fullName} LIKE ${likePattern(query.search)} ESCAPE '\\'`,
      )
    : undefined;
  const filter = where(
    eq(employees.organizationId, organizationId),
    eq(employees.isArchived, query.archived),
    search,
    query.department ? sameText(employees.department, query.department) : undefined,
    query.status ? eq(employees.status, query.status) : undefined,
    query.employeeType ? eq(employees.employeeType, query.employeeType) : undefined,
  );
  const total = db.select({ n: count() }).from(employees).where(filter).get()?.n ?? 0;
  const column = SORTABLE[query.sortBy as keyof typeof SORTABLE] ?? employees.employeeCode;
  const order = query.sortOrder === "desc" ? desc : asc;
  const items = db
    .select()
    .from(employees)
    .where(filter)
    .orderBy(order(column), asc(employees.employeeCode))
    .limit(paging(query).limit)
    .offset(paging(query).offset)
    .all();
  return { items, total };
}

// ---------------------------------------------------------------------------------------------
// Validation shared by create and edit
// ---------------------------------------------------------------------------------------------

/** The department as spelled in the company's list; it must exist and be active. */
function canonicalDepartment(db: Db, organizationId: string, name: string): string {
  const row = db
    .select()
    .from(departments)
    .where(and(eq(departments.organizationId, organizationId), sameText(departments.name, name)))
    .get();
  if (!row) throw fieldError("department", "No department with this name. Create it first.");
  if (!row.isActive) throw fieldError("department", "This department is inactive.");
  return row.name;
}

/** A job position matching a designation takes its spelling; anything else is kept as typed. */
function canonicalPosition(db: Db, organizationId: string, title: string): string {
  const row = db
    .select({ title: designations.title })
    .from(designations)
    .where(
      and(eq(designations.organizationId, organizationId), sameText(designations.title, title)),
    )
    .get();
  return row?.title ?? title;
}

function checkUnique(
  db: Db,
  organizationId: string,
  values: { email?: string | undefined; employeeCode?: string | null | undefined },
  id?: string,
) {
  const taken = (condition: ReturnType<typeof sameText>) =>
    db
      .select({ id: employees.id })
      .from(employees)
      .where(
        where(eq(employees.organizationId, organizationId), condition, notId(employees.id, id)),
      )
      .get() !== undefined;
  if (values.email)
    assertFree(
      taken(sameText(employees.email, values.email)),
      "email",
      "Another employee already uses this email.",
    );
  if (values.employeeCode)
    assertFree(
      taken(sameText(employees.employeeCode, values.employeeCode)),
      "employeeCode",
      "Another employee already has this code.",
    );
}

/** Same company, not archived, not themselves, and no A → B → A management loop. */
function checkManager(db: Db, organizationId: string, managerId: string, employeeId?: string) {
  if (managerId === employeeId)
    throw fieldError("managerId", "An employee can't manage themselves.");
  const manager = db
    .select()
    .from(employees)
    .where(and(eq(employees.id, managerId), eq(employees.organizationId, organizationId)))
    .get();
  if (!manager) throw fieldError("managerId", "Manager not found.");
  if (manager.isArchived) throw fieldError("managerId", "This manager is archived.");
  if (!employeeId) return;
  const seen = new Set([employeeId]);
  let node: Employee | undefined = manager;
  while (node?.managerId) {
    if (seen.has(node.managerId) || seen.size > 10_000) {
      throw fieldError("managerId", "This would create a management loop.");
    }
    seen.add(node.id);
    node = db.select().from(employees).where(eq(employees.id, node.managerId)).get();
  }
}

function checkSchedule(db: Db, organizationId: string, scheduleId: string) {
  const row = db
    .select()
    .from(workingSchedules)
    .where(
      and(eq(workingSchedules.id, scheduleId), eq(workingSchedules.organizationId, organizationId)),
    )
    .get();
  if (!row) throw fieldError("workingScheduleId", "Working schedule not found.");
  if (row.isArchived) throw fieldError("workingScheduleId", "This working schedule is archived.");
}

/** Next free `EMP-####` code: one past the highest number in use, starting at EMP-1001. */
function nextCode(db: Db, organizationId: string): string {
  const row = db
    .select({
      n: sql<number | null>`max(cast(substr(${employees.employeeCode}, 5) as integer))`,
    })
    .from(employees)
    .where(
      and(
        eq(employees.organizationId, organizationId),
        sql`${employees.employeeCode} GLOB 'EMP-[0-9]*'`,
      ),
    )
    .get();
  return `EMP-${Math.max(1000, row?.n ?? 0) + 1}`;
}

// ---------------------------------------------------------------------------------------------
// Create and edit
// ---------------------------------------------------------------------------------------------

export function createEmployee(db: Db, scope: Scope, body: EmployeeCreate, now: Date) {
  return db.transaction((tx) => {
    const org = scope.organizationId;
    const values = {
      ...body,
      employeeCode: body.employeeCode ?? nextCode(tx, org),
      department: canonicalDepartment(tx, org, body.department),
      jobPosition: canonicalPosition(tx, org, body.jobPosition),
    };
    checkUnique(tx, org, values);
    if (values.managerId) checkManager(tx, org, values.managerId);
    if (values.workingScheduleId) checkSchedule(tx, org, values.workingScheduleId);
    const row = tx
      .insert(employees)
      .values({ ...values, organizationId: org, createdAt: now, updatedAt: now })
      .returning()
      .get();
    audit(
      tx,
      scope,
      { action: "employee.create", entityType: "Employee", entityId: row.id, newValues: values },
      now,
    );
    return row;
  });
}

export function updateEmployee(db: Db, scope: Scope, id: string, body: EmployeeUpdate, now: Date) {
  return db.transaction((tx) => {
    const org = scope.organizationId;
    const before = findEmployee(tx, org, id);
    const values = { ...body };
    if (
      values.department !== undefined &&
      values.department.toLowerCase() !== before.department.toLowerCase()
    )
      values.department = canonicalDepartment(tx, org, values.department);
    if (values.jobPosition !== undefined)
      values.jobPosition = canonicalPosition(tx, org, values.jobPosition);

    const diff = changes(before, values);
    if (!diff) return before;
    const next = diff.newValues;
    checkUnique(tx, org, { email: next.email }, id);
    if (next.managerId) checkManager(tx, org, next.managerId, id);
    if (next.workingScheduleId) checkSchedule(tx, org, next.workingScheduleId);
    if (
      "terminationDate" in next &&
      before.status !== "TERMINATED" &&
      next.terminationDate !== null
    ) {
      throw fieldError(
        "terminationDate",
        "Only a terminated employee has a termination date. Use Terminate.",
      );
    }
    if (
      before.status === "TERMINATED" &&
      "terminationDate" in next &&
      next.terminationDate === null
    ) {
      throw fieldError(
        "terminationDate",
        "A terminated employee needs a termination date. Use Reactivate.",
      );
    }
    const hire = values.hireDate ?? before.hireDate;
    const end = "terminationDate" in values ? values.terminationDate : before.terminationDate;
    if (end && end < hire)
      throw fieldError("terminationDate", "Termination date can't be before the hire date.");

    const after = tx
      .update(employees)
      .set({ ...values, updatedAt: now })
      .where(eq(employees.id, id))
      .returning()
      .get();
    audit(
      tx,
      scope,
      { action: "employee.update", entityType: "Employee", entityId: id, ...diff },
      now,
    );
    return after;
  });
}

// ---------------------------------------------------------------------------------------------
// Lifecycle: there is no DELETE. An employee is the root of payslips, contracts and attendance.
// ---------------------------------------------------------------------------------------------

/** Refused while an ACTIVE contract exists: archiving would hide someone who is still paid. */
export function archiveEmployee(
  db: Db,
  scope: Scope,
  id: string,
  reason: string | null | undefined,
  now: Date,
) {
  return db.transaction((tx) => {
    const before = findEmployee(tx, scope.organizationId, id);
    assertArchivable(before);
    const active = tx
      .select({ n: count() })
      .from(contracts)
      .where(and(eq(contracts.employeeId, id), eq(contracts.status, "ACTIVE")))
      .get()?.n;
    if (active) {
      throw conflict(
        "This employee still has an active contract. Terminate it first, then archive the employee.",
        "EMPLOYEE_HAS_ACTIVE_CONTRACT",
      );
    }
    const after = tx
      .update(employees)
      .set(archiveValues(scope.userId, now, reason))
      .where(eq(employees.id, id))
      .returning()
      .get();
    audit(
      tx,
      scope,
      {
        action: "employee.archive",
        entityType: "Employee",
        entityId: id,
        newValues: { employeeCode: before.employeeCode, reason: reason ?? null },
      },
      now,
    );
    return after;
  });
}

export function restoreEmployee(db: Db, scope: Scope, id: string, now: Date) {
  return db.transaction((tx) => {
    const before = findEmployee(tx, scope.organizationId, id);
    assertRestorable(before);
    const after = tx
      .update(employees)
      .set(restoreValues(now))
      .where(eq(employees.id, id))
      .returning()
      .get();
    audit(tx, scope, { action: "employee.restore", entityType: "Employee", entityId: id }, now);
    return after;
  });
}

/**
 * Ends employment on `terminationDate`. Contracts follow: an ACTIVE one that already started is
 * TERMINATED and ends that day; one that would only start later, and any DRAFT, is CANCELLED
 * (the old code set an end date before the start date there and the save failed).
 */
export function terminateEmployee(
  db: Db,
  scope: Scope,
  id: string,
  body: { terminationDate: string; reason?: string | null | undefined },
  now: Date,
) {
  return db.transaction((tx) => {
    const before = findEmployee(tx, scope.organizationId, id);
    if (before.status === "TERMINATED")
      throw conflict("This employee is already terminated.", "ALREADY_TERMINATED");
    if (before.isArchived)
      throw conflict("This employee is archived. Restore them first.", "ARCHIVED");
    const effective = body.terminationDate;
    if (effective < before.hireDate)
      throw fieldError("terminationDate", "Termination date can't be before the hire date.");

    const open = tx
      .select()
      .from(contracts)
      .where(and(eq(contracts.employeeId, id), inArray(contracts.status, ["ACTIVE", "DRAFT"])))
      .all();
    const closed: { contractNumber: string; status: string; endDate: string | null }[] = [];
    for (const c of open) {
      const cancel = c.status === "DRAFT" || c.startDate > effective;
      const endDate = cancel
        ? c.endDate
        : c.endDate === null || c.endDate > effective
          ? effective
          : c.endDate;
      const status = cancel ? "CANCELLED" : "TERMINATED";
      tx.update(contracts)
        .set({ status, endDate, updatedAt: now })
        .where(eq(contracts.id, c.id))
        .run();
      closed.push({ contractNumber: c.contractNumber, status, endDate });
    }
    const after = tx
      .update(employees)
      .set({ status: "TERMINATED", terminationDate: effective, updatedAt: now })
      .where(eq(employees.id, id))
      .returning()
      .get();
    audit(
      tx,
      scope,
      {
        action: "employee.terminate",
        entityType: "Employee",
        entityId: id,
        oldValues: { status: before.status },
        newValues: {
          status: "TERMINATED",
          terminationDate: effective,
          reason: body.reason ?? null,
          contracts: closed,
        },
      },
      now,
    );
    return after;
  });
}

/** Back to ACTIVE. Earlier contracts stay closed: a returning employee gets a new contract. */
export function reactivateEmployee(db: Db, scope: Scope, id: string, now: Date) {
  return db.transaction((tx) => {
    const before = findEmployee(tx, scope.organizationId, id);
    if (before.status === "ACTIVE")
      throw conflict("This employee is already active.", "ALREADY_ACTIVE");
    if (before.isArchived)
      throw conflict("This employee is archived. Restore them first.", "ARCHIVED");
    const after = tx
      .update(employees)
      .set({ status: "ACTIVE", terminationDate: null, updatedAt: now })
      .where(eq(employees.id, id))
      .returning()
      .get();
    audit(
      tx,
      scope,
      {
        action: "employee.reactivate",
        entityType: "Employee",
        entityId: id,
        oldValues: { status: before.status, terminationDate: before.terminationDate },
        newValues: { status: "ACTIVE" },
      },
      now,
    );
    return after;
  });
}

/** Day-to-day moves between ACTIVE, ON_LEAVE and INACTIVE. A terminated employee needs Reactivate. */
export function setEmployeeStatus(
  db: Db,
  scope: Scope,
  id: string,
  status: Exclude<EmployeeStatus, "TERMINATED">,
  now: Date,
) {
  return db.transaction((tx) => {
    const before = findEmployee(tx, scope.organizationId, id);
    if (before.status === "TERMINATED") {
      throw conflict(
        "This employee is terminated. Use Reactivate to bring them back.",
        "INVALID_STATUS_TRANSITION",
      );
    }
    if (before.status === status) return before;
    const after = tx
      .update(employees)
      .set({ status, updatedAt: now })
      .where(eq(employees.id, id))
      .returning()
      .get();
    audit(
      tx,
      scope,
      {
        action: "employee.status_changed",
        entityType: "Employee",
        entityId: id,
        oldValues: { status: before.status },
        newValues: { status },
      },
      now,
    );
    return after;
  });
}

// ---------------------------------------------------------------------------------------------
// 360° overview and payroll history
// ---------------------------------------------------------------------------------------------

function monthStart(today: string): string {
  return `${today.slice(0, 8)}01`;
}

function daysUntil(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export interface OverviewOptions {
  today: string;
  /** Payroll figures are shown only to callers who may read payslips. */
  withPayroll: boolean;
}

export function employeeOverview(
  db: Db,
  organizationId: string,
  id: string,
  options: OverviewOptions,
) {
  const employee = findEmployee(db, organizationId, id);
  const { today } = options;

  const contractRows = db
    .select()
    .from(contracts)
    .where(and(eq(contracts.employeeId, id), eq(contracts.organizationId, organizationId)))
    .orderBy(desc(contracts.startDate))
    .all();
  const activeContract = contractRows.find((c) => c.status === "ACTIVE") ?? null;

  // Attendance this month so far.
  const from = monthStart(today);
  const days = db
    .select()
    .from(attendance)
    .where(
      and(
        eq(attendance.employeeId, id),
        eq(attendance.organizationId, organizationId),
        eq(attendance.isArchived, false),
        gte(attendance.date, from),
        lte(attendance.date, today),
      ),
    )
    .all();
  const present = days.filter((d) => ["PRESENT", "LATE", "OVERTIME"].includes(d.status)).length;
  const attendanceSummary = {
    periodStart: from,
    periodEnd: today,
    records: days.length,
    presentDays: present,
    absentDays: days.filter((d) => d.status === "ABSENT").length,
    missingCheckoutDays: days.filter((d) => d.status === "MISSING_CHECKOUT").length,
    workedHoursX100: days.reduce((sum, d) => sum + d.workedHoursX100, 0),
    overtimeHoursX100: days.reduce((sum, d) => sum + d.overtimeHoursX100, 0),
    /** Tenths of a percent, rounded half-even like the old `quantize(Decimal("0.1"))`. */
    attendanceRateX10: days.length ? divHalfEven(present * 1000, days.length) : 0,
  };

  // Time off: requests by status; approved amounts split by unit (days and hours don't add up).
  const requests = db
    .select({
      status: timeOffRequests.status,
      durationX100: timeOffRequests.durationX100,
      unit: timeOffTypes.unit,
    })
    .from(timeOffRequests)
    .innerJoin(timeOffTypes, eq(timeOffTypes.id, timeOffRequests.timeOffTypeId))
    .where(and(eq(timeOffRequests.employeeId, id), eq(timeOffTypes.organizationId, organizationId)))
    .all();
  const approved = requests.filter((r) => r.status === "APPROVED");
  const timeOffSummary = {
    totalRequests: requests.length,
    pending: requests.filter((r) => r.status === "SUBMITTED").length,
    approved: approved.length,
    refused: requests.filter((r) => r.status === "REFUSED").length,
    approvedDaysX100: approved
      .filter((r) => r.unit === "DAYS")
      .reduce((s, r) => s + r.durationX100, 0),
    approvedHoursX100: approved
      .filter((r) => r.unit === "HOURS")
      .reduce((s, r) => s + r.durationX100, 0),
  };

  const allocationSummary = db
    .select({ allocation: timeOffAllocations, type: timeOffTypes })
    .from(timeOffAllocations)
    .innerJoin(timeOffTypes, eq(timeOffTypes.id, timeOffAllocations.timeOffTypeId))
    .where(
      and(
        eq(timeOffAllocations.employeeId, id),
        eq(timeOffTypes.organizationId, organizationId),
        ne(timeOffAllocations.status, "CANCELLED"),
      ),
    )
    .orderBy(asc(timeOffTypes.code), desc(timeOffAllocations.validityStart))
    .all()
    .map(({ allocation: a, type: t }) => ({
      allocationId: a.id,
      typeCode: t.code,
      typeName: t.name,
      unit: t.unit,
      status: a.status,
      allocatedX100: a.allocatedAmountX100,
      takenX100: a.takenAmountX100,
      remainingX100: a.allocatedAmountX100 - a.takenAmountX100,
      validityStart: a.validityStart,
      validityEnd: a.validityEnd,
    }));

  let payrollSummary = null;
  let latestPayslip = null;
  if (options.withPayroll) {
    const slips = db
      .select()
      .from(payslips)
      .where(
        and(
          eq(payslips.employeeId, id),
          eq(payslips.organizationId, organizationId),
          ne(payslips.status, "CANCELLED"),
        ),
      )
      .orderBy(desc(payslips.periodStart), desc(payslips.createdAt))
      .all();
    const finalized = slips.filter((p) => (FINALIZED as readonly string[]).includes(p.status));
    const totalNet = finalized.reduce((s, p) => s + p.netSalaryPaise, 0);
    payrollSummary = {
      payslipCount: slips.length,
      finalizedCount: finalized.length,
      totalNetPaidPaise: totalNet,
      averageNetPaise: finalized.length ? divHalfEven(totalNet, finalized.length) : 0,
    };
    latestPayslip = slips[0] ?? null;
  }

  const warnings: { code: string; severity: "WARNING" | "ERROR"; message: string }[] = [];
  if (!employee.bankAccountNumber || !employee.bankIdentifier) {
    warnings.push({
      code: "MISSING_BANK_DETAILS",
      severity: "WARNING",
      message: "Bank details are missing; payment can't be processed.",
    });
  }
  if (!activeContract && employee.status === "ACTIVE") {
    warnings.push({
      code: "NO_ACTIVE_CONTRACT",
      severity: "ERROR",
      message: "Employee is active but has no active contract.",
    });
  }
  if (activeContract?.endDate) {
    const left = daysUntil(today, activeContract.endDate);
    if (left >= 0 && left <= 30) {
      warnings.push({
        code: "CONTRACT_EXPIRING",
        severity: "WARNING",
        message: `Contract expires in ${left} day(s).`,
      });
    }
  }
  const overlaps = detectOverlaps(contractRows);
  if (overlaps.length) {
    warnings.push({
      code: "CONCURRENT_CONTRACTS",
      severity: "ERROR",
      message: `${overlaps.length} overlapping active contract pair(s) detected.`,
    });
  }

  return {
    employee,
    activeContract,
    contractsCount: contractRows.length,
    attendanceSummary,
    timeOffSummary,
    allocationSummary,
    payrollSummary,
    latestPayslip,
    warnings,
  };
}

/** Every payslip of the employee, newest period first, with the latest payment's status. */
export function payrollHistory(
  db: Db,
  organizationId: string,
  id: string,
  options: { finalizedOnly: boolean },
) {
  findEmployee(db, organizationId, id);
  const slips = db
    .select()
    .from(payslips)
    .where(
      and(
        eq(payslips.employeeId, id),
        eq(payslips.organizationId, organizationId),
        options.finalizedOnly ? inArray(payslips.status, [...FINALIZED]) : undefined,
      ),
    )
    .orderBy(desc(payslips.periodStart), desc(payslips.createdAt))
    .all();
  const ids = slips.map((s) => s.id);
  // The old code took `payments[-1]` from an unordered relationship; here it is the newest one.
  const latestPayment = new Map<string, string>();
  if (ids.length) {
    const rows = db
      .select({ payslipId: payments.payslipId, status: payments.status })
      .from(payments)
      .where(inArray(payments.payslipId, ids))
      .orderBy(asc(payments.createdAt), asc(payments.id))
      .all();
    for (const r of rows) latestPayment.set(r.payslipId, r.status);
  }
  return slips.map((s) => ({ payslip: s, paymentStatus: latestPayment.get(s.id) ?? null }));
}
