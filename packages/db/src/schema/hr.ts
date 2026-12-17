/**
 * HR tables: working schedules and their days, employees, contracts and attendance.
 * Also time-off types, allocations and requests. Archivable, with dates and statuses CHECKed.
 */
import {
  ALLOCATION_STATUSES,
  ATTENDANCE_STATUSES,
  CONTRACT_STATUSES,
  EMPLOYEE_STATUSES,
  EMPLOYEE_TYPES,
  SCHEDULE_TYPES,
  TIME_OFF_STATUSES,
  TIME_OFF_UNITS,
  WAGE_TYPES,
  type AllocationStatus,
  type AttendanceStatus,
  type ContractStatus,
  type EmployeeStatus,
  type EmployeeType,
  type ScheduleType,
  type TimeOffStatus,
  type TimeOffUnit,
  type WageType,
} from "@peoplepay360/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import { users } from "./auth.js";
import {
  archivable,
  bool,
  date,
  dateOrder,
  enumCheck,
  id,
  isoDate,
  isoTime,
  nonNegative,
  organizationId,
  timeOfDay,
  timestamp,
  timestamps,
  userRef,
} from "./columns.js";
import { salaryStructures } from "./payroll.js";

export const workingSchedules = sqliteTable(
  "working_schedules",
  {
    id: id(),
    organizationId: organizationId(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    scheduleType: text("schedule_type").$type<ScheduleType>().notNull().default("FIXED"),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    /** Derived from the day rows by the schedule service; never taken from input. */
    weeklyHoursX100: integer("weekly_hours_x100").notNull().default(0),
    active: bool("active").notNull().default(true),
    description: text("description"),
    ...archivable(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("uq_working_schedules_org_code").on(t.organizationId, t.code),
    enumCheck("ck_working_schedules_type", "schedule_type", SCHEDULE_TYPES),
    nonNegative("ck_working_schedules_weekly_hours", "weekly_hours_x100"),
  ],
);

/** One row per weekday (0 = Monday … 6 = Sunday). Scoped through its schedule. */
export const workingScheduleDays = sqliteTable(
  "working_schedule_days",
  {
    id: id(),
    workingScheduleId: text("working_schedule_id")
      .notNull()
      .references(() => workingSchedules.id, { onDelete: "cascade" }),
    weekday: integer("weekday").notNull(),
    isWorkingDay: bool("is_working_day").notNull().default(true),
    startTime: timeOfDay("start_time"),
    endTime: timeOfDay("end_time"),
    breakMinutes: integer("break_minutes").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("uq_working_schedule_days_weekday").on(t.workingScheduleId, t.weekday),
    check("ck_working_schedule_days_weekday", sql.raw(`"weekday" BETWEEN 0 AND 6`)),
    nonNegative("ck_working_schedule_days_break", "break_minutes"),
    isoTime("ck_working_schedule_days_start", "start_time"),
    isoTime("ck_working_schedule_days_end", "end_time"),
  ],
);

/** The central HR record. `department` is text (not a foreign key), as in the old app. */
export const employees = sqliteTable(
  "employees",
  {
    id: id(),
    organizationId: organizationId(),
    employeeCode: text("employee_code").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    dateOfBirth: date("date_of_birth"),
    gender: text("gender"),
    hireDate: date("hire_date").notNull(),
    terminationDate: date("termination_date"),
    department: text("department").notNull(),
    jobPosition: text("job_position").notNull(),
    employeeType: text("employee_type").$type<EmployeeType>().notNull().default("FULL_TIME"),
    status: text("status").$type<EmployeeStatus>().notNull().default("ACTIVE"),
    managerId: text("manager_id").references((): AnySQLiteColumn => employees.id, {
      onDelete: "set null",
    }),
    address: text("address"),
    city: text("city"),
    state: text("state"),
    country: text("country"),
    postalCode: text("postal_code"),
    bankName: text("bank_name"),
    bankAccountNumber: text("bank_account_number"),
    bankAccountHolder: text("bank_account_holder"),
    /** IFSC. */
    bankIdentifier: text("bank_identifier"),
    /** PAN. */
    taxIdentifier: text("tax_identifier"),
    avatarUrl: text("avatar_url"),
    workingScheduleId: text("working_schedule_id").references(() => workingSchedules.id, {
      onDelete: "set null",
    }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    ...archivable(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("uq_employees_org_code").on(t.organizationId, t.employeeCode),
    uniqueIndex("uq_employees_org_email").on(t.organizationId, t.email),
    uniqueIndex("uq_employees_user").on(t.userId),
    index("ix_employees_org_department_status").on(t.organizationId, t.department, t.status),
    index("ix_employees_org_status").on(t.organizationId, t.status),
    index("ix_employees_org_name").on(t.organizationId, t.lastName, t.firstName),
    index("ix_employees_manager").on(t.managerId),
    index("ix_employees_schedule").on(t.workingScheduleId),
    enumCheck("ck_employees_type", "employee_type", EMPLOYEE_TYPES),
    enumCheck("ck_employees_status", "status", EMPLOYEE_STATUSES),
    isoDate("ck_employees_dob", "date_of_birth"),
    isoDate("ck_employees_hire_date", "hire_date"),
    isoDate("ck_employees_termination_date", "termination_date"),
    dateOrder("ck_employees_termination_order", "hire_date", "termination_date"),
  ],
);

/** Period-scoped employment terms. `end_date` NULL = open-ended. */
export const contracts = sqliteTable(
  "contracts",
  {
    id: id(),
    organizationId: organizationId(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    contractNumber: text("contract_number").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    /** Per month, year, hour or day depending on `wage_type`. */
    wagePaise: integer("wage_paise").notNull(),
    wageType: text("wage_type").$type<WageType>().notNull().default("MONTHLY"),
    department: text("department"),
    jobPosition: text("job_position"),
    employmentType: text("employment_type").$type<EmployeeType>().notNull().default("FULL_TIME"),
    salaryStructureId: text("salary_structure_id").references(() => salaryStructures.id, {
      onDelete: "set null",
    }),
    workingScheduleId: text("working_schedule_id").references(() => workingSchedules.id, {
      onDelete: "set null",
    }),
    status: text("status").$type<ContractStatus>().notNull().default("DRAFT"),
    terms: text("terms"),
    ...archivable(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("uq_contracts_org_number").on(t.organizationId, t.contractNumber),
    index("ix_contracts_employee_dates").on(t.employeeId, t.startDate, t.endDate),
    index("ix_contracts_org_status").on(t.organizationId, t.status),
    index("ix_contracts_structure").on(t.salaryStructureId),
    index("ix_contracts_schedule").on(t.workingScheduleId),
    nonNegative("ck_contracts_wage", "wage_paise"),
    enumCheck("ck_contracts_wage_type", "wage_type", WAGE_TYPES),
    enumCheck("ck_contracts_employment_type", "employment_type", EMPLOYEE_TYPES),
    enumCheck("ck_contracts_status", "status", CONTRACT_STATUSES),
    isoDate("ck_contracts_start", "start_date"),
    isoDate("ck_contracts_end", "end_date"),
    dateOrder("ck_contracts_date_order", "start_date", "end_date"),
  ],
);

export const attendance = sqliteTable(
  "attendance",
  {
    id: id(),
    organizationId: organizationId(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    date: date("date").notNull(),
    checkIn: timeOfDay("check_in"),
    checkOut: timeOfDay("check_out"),
    workedHoursX100: integer("worked_hours_x100").notNull().default(0),
    expectedHoursX100: integer("expected_hours_x100").notNull().default(0),
    overtimeHoursX100: integer("overtime_hours_x100").notNull().default(0),
    status: text("status").$type<AttendanceStatus>().notNull().default("PRESENT"),
    correctionReason: text("correction_reason"),
    correctedBy: userRef("corrected_by"),
    correctedAt: timestamp("corrected_at"),
    ...archivable(),
    ...timestamps(),
  },
  (t) => [
    // One *live* record per employee per day; archived rows are kept as evidence.
    uniqueIndex("uq_attendance_employee_date_live")
      .on(t.employeeId, t.date)
      .where(sql.raw(`"is_archived" = 0`)),
    index("ix_attendance_org_date").on(t.organizationId, t.date),
    index("ix_attendance_employee_date").on(t.employeeId, t.date),
    index("ix_attendance_org_status").on(t.organizationId, t.status),
    enumCheck("ck_attendance_status", "status", ATTENDANCE_STATUSES),
    nonNegative("ck_attendance_worked", "worked_hours_x100"),
    nonNegative("ck_attendance_expected", "expected_hours_x100"),
    nonNegative("ck_attendance_overtime", "overtime_hours_x100"),
    isoDate("ck_attendance_date", "date"),
    isoTime("ck_attendance_check_in", "check_in"),
    isoTime("ck_attendance_check_out", "check_out"),
  ],
);

export const timeOffTypes = sqliteTable(
  "time_off_types",
  {
    id: id(),
    organizationId: organizationId(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    unit: text("unit").$type<TimeOffUnit>().notNull().default("DAYS"),
    requiresAllocation: bool("requires_allocation").notNull().default(true),
    requiresApproval: bool("requires_approval").notNull().default(true),
    payrollIntegration: bool("payroll_integration").notNull().default(true),
    isPaid: bool("is_paid").notNull().default(true),
    allowNegativeBalance: bool("allow_negative_balance").notNull().default(false),
    active: bool("active").notNull().default(true),
    description: text("description"),
    ...archivable(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("uq_time_off_types_org_code").on(t.organizationId, t.code),
    enumCheck("ck_time_off_types_unit", "unit", TIME_OFF_UNITS),
  ],
);

/** Leave balance. `remaining` is derived (allocated − taken), never stored. Scoped through the employee. */
export const timeOffAllocations = sqliteTable(
  "time_off_allocations",
  {
    id: id(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    timeOffTypeId: text("time_off_type_id")
      .notNull()
      .references(() => timeOffTypes.id, { onDelete: "restrict" }),
    allocatedAmountX100: integer("allocated_amount_x100").notNull(),
    takenAmountX100: integer("taken_amount_x100").notNull().default(0),
    validityStart: date("validity_start").notNull(),
    validityEnd: date("validity_end"),
    status: text("status").$type<AllocationStatus>().notNull().default("CONFIRMED"),
    approvedBy: userRef("approved_by"),
    approvedAt: timestamp("approved_at"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [
    index("ix_time_off_allocations_employee_type").on(t.employeeId, t.timeOffTypeId),
    index("ix_time_off_allocations_type").on(t.timeOffTypeId),
    nonNegative("ck_time_off_allocations_allocated", "allocated_amount_x100"),
    enumCheck("ck_time_off_allocations_status", "status", ALLOCATION_STATUSES),
    isoDate("ck_time_off_allocations_start", "validity_start"),
    isoDate("ck_time_off_allocations_end", "validity_end"),
    dateOrder("ck_time_off_allocations_order", "validity_start", "validity_end"),
  ],
);

/** A leave request. `duration` is computed from the schedule, never from the client. Scoped through the employee. */
export const timeOffRequests = sqliteTable(
  "time_off_requests",
  {
    id: id(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    timeOffTypeId: text("time_off_type_id")
      .notNull()
      .references(() => timeOffTypes.id, { onDelete: "restrict" }),
    allocationId: text("allocation_id").references(() => timeOffAllocations.id, {
      onDelete: "set null",
    }),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    durationX100: integer("duration_x100").notNull(),
    reason: text("reason"),
    status: text("status").$type<TimeOffStatus>().notNull().default("DRAFT"),
    approvedBy: userRef("approved_by"),
    approvedAt: timestamp("approved_at"),
    rejectionReason: text("rejection_reason"),
    ...timestamps(),
  },
  (t) => [
    index("ix_time_off_requests_employee_dates").on(t.employeeId, t.startDate, t.endDate),
    index("ix_time_off_requests_status").on(t.status),
    index("ix_time_off_requests_type").on(t.timeOffTypeId),
    index("ix_time_off_requests_allocation").on(t.allocationId),
    nonNegative("ck_time_off_requests_duration", "duration_x100"),
    enumCheck("ck_time_off_requests_status", "status", TIME_OFF_STATUSES),
    isoDate("ck_time_off_requests_start", "start_date"),
    isoDate("ck_time_off_requests_end", "end_date"),
    dateOrder("ck_time_off_requests_order", "start_date", "end_date"),
  ],
);
