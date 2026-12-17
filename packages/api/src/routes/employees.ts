/**
 * Employee routes (11): directory, create, read, edit, archive/restore, terminate/reactivate,
 * status.
 * Also the 360-degree overview and payroll history (needs payslip:read). There is no DELETE route.
 */
import {
  archiveSchema,
  EMPLOYEE_STATUSES,
  EMPLOYEE_TYPES,
  employeeCreateSchema,
  employeeStatusSchema,
  employeeTerminateSchema,
  employeeUpdateSchema,
  listQuerySchema,
  fields,
} from "@peoplepay360/shared";
import { Hono } from "hono";
import { z } from "zod";
import { currentAuth, requirePermission, scopeOf } from "../auth/middleware.js";
import { todayIn, type AppEnv } from "../context.js";
import { money, quantity } from "../format.js";
import { jsonBody, page, queryParams } from "../http.js";
import { contractOut, employeeOut, payslipSummaryOut, tenthsPercent } from "../serialize.js";
import * as svc from "../services/employees.js";

const employeeQuerySchema = listQuerySchema
  .pick({ page: true, pageSize: true, search: true, sortBy: true, sortOrder: true })
  .extend({
    department: z.string().trim().max(100).optional(),
    status: z.enum(EMPLOYEE_STATUSES).optional(),
    employeeType: z.enum(EMPLOYEE_TYPES).optional(),
    archived: fields.queryBool().default(false),
  });

const historyRow = ({ payslip, paymentStatus }: ReturnType<typeof svc.payrollHistory>[number]) => ({
  ...payslipSummaryOut(payslip),
  paymentStatus,
});

export const employeeRoutes = new Hono<AppEnv>()
  .get("/", requirePermission("employee:read"), queryParams(employeeQuerySchema), (c) => {
    const query = c.req.valid("query");
    const { items, total } = svc.listEmployees(c.var.deps.db, currentAuth(c).organizationId, query);
    return c.json({ data: page(items.map(employeeOut), total, query) });
  })
  .post("/", requirePermission("employee:create"), jsonBody(employeeCreateSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = svc.createEmployee(db, scopeOf(c), c.req.valid("json"), clock.now());
    return c.json({ data: employeeOut(row) }, 201);
  })
  .get("/:id", requirePermission("employee:read"), (c) => {
    const row = svc.findEmployee(c.var.deps.db, currentAuth(c).organizationId, c.req.param("id"));
    return c.json({ data: employeeOut(row) });
  })
  .patch("/:id", requirePermission("employee:update"), jsonBody(employeeUpdateSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = svc.updateEmployee(
      db,
      scopeOf(c),
      c.req.param("id"),
      c.req.valid("json"),
      clock.now(),
    );
    return c.json({ data: employeeOut(row) });
  })

  // Lifecycle
  .post("/:id/archive", requirePermission("employee:delete"), jsonBody(archiveSchema), (c) => {
    const { db, clock } = c.var.deps;
    const row = svc.archiveEmployee(
      db,
      scopeOf(c),
      c.req.param("id"),
      c.req.valid("json").reason,
      clock.now(),
    );
    return c.json({ data: employeeOut(row) });
  })
  .post("/:id/restore", requirePermission("employee:update"), (c) => {
    const { db, clock } = c.var.deps;
    return c.json({
      data: employeeOut(svc.restoreEmployee(db, scopeOf(c), c.req.param("id"), clock.now())),
    });
  })
  .post(
    "/:id/terminate",
    requirePermission("employee:update"),
    jsonBody(employeeTerminateSchema),
    (c) => {
      const { db, clock, config } = c.var.deps;
      const body = c.req.valid("json");
      const row = svc.terminateEmployee(
        db,
        scopeOf(c),
        c.req.param("id"),
        {
          terminationDate: body.terminationDate ?? todayIn(clock.now(), config.timeZone),
          reason: body.reason,
        },
        clock.now(),
      );
      return c.json({ data: employeeOut(row) });
    },
  )
  .post("/:id/reactivate", requirePermission("employee:update"), (c) => {
    const { db, clock } = c.var.deps;
    return c.json({
      data: employeeOut(svc.reactivateEmployee(db, scopeOf(c), c.req.param("id"), clock.now())),
    });
  })
  .post(
    "/:id/status",
    requirePermission("employee:update"),
    jsonBody(employeeStatusSchema),
    (c) => {
      const { db, clock } = c.var.deps;
      const row = svc.setEmployeeStatus(
        db,
        scopeOf(c),
        c.req.param("id"),
        c.req.valid("json").status,
        clock.now(),
      );
      return c.json({ data: employeeOut(row) });
    },
  )

  // 360° overview: payroll figures only for callers who may read payslips.
  .get("/:id/overview", requirePermission("employee:read"), (c) => {
    const { db, clock, config } = c.var.deps;
    const auth = currentAuth(c);
    const o = svc.employeeOverview(db, auth.organizationId, c.req.param("id"), {
      today: todayIn(clock.now(), config.timeZone),
      withPayroll: auth.permissions.has("payslip:read"),
    });
    const a = o.attendanceSummary;
    const t = o.timeOffSummary;
    return c.json({
      data: {
        employee: employeeOut(o.employee),
        activeContract: o.activeContract ? contractOut(o.activeContract) : null,
        contractsCount: o.contractsCount,
        attendanceSummary: {
          periodStart: a.periodStart,
          periodEnd: a.periodEnd,
          records: a.records,
          presentDays: a.presentDays,
          absentDays: a.absentDays,
          missingCheckoutDays: a.missingCheckoutDays,
          workedHours: quantity(a.workedHoursX100),
          overtimeHours: quantity(a.overtimeHoursX100),
          attendanceRate: tenthsPercent(a.attendanceRateX10),
        },
        timeOffSummary: {
          totalRequests: t.totalRequests,
          pending: t.pending,
          approved: t.approved,
          refused: t.refused,
          approvedDays: quantity(t.approvedDaysX100),
          approvedHours: quantity(t.approvedHoursX100),
        },
        allocationSummary: o.allocationSummary.map((x) => ({
          allocationId: x.allocationId,
          typeCode: x.typeCode,
          typeName: x.typeName,
          unit: x.unit,
          status: x.status,
          allocated: quantity(x.allocatedX100),
          taken: quantity(x.takenX100),
          remaining: quantity(x.remainingX100),
          validityStart: x.validityStart,
          validityEnd: x.validityEnd,
        })),
        payrollSummary: o.payrollSummary && {
          payslipCount: o.payrollSummary.payslipCount,
          finalizedCount: o.payrollSummary.finalizedCount,
          totalNetPaid: money(o.payrollSummary.totalNetPaidPaise),
          averageNet: money(o.payrollSummary.averageNetPaise),
        },
        latestPayslip: o.latestPayslip ? payslipSummaryOut(o.latestPayslip) : null,
        warnings: o.warnings,
      },
    });
  })
  .get("/:id/payroll-history", requirePermission("employee:read", "payslip:read"), (c) => {
    const rows = svc.payrollHistory(
      c.var.deps.db,
      currentAuth(c).organizationId,
      c.req.param("id"),
      {
        finalizedOnly: false,
      },
    );
    return c.json({ data: rows.map(historyRow) });
  });
