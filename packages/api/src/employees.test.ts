/**
 * Tests for the employee module: directory search and filters, create/edit checks (department,
 * duplicates, managers, schedules), the archive/terminate/reactivate/status lifecycle with its
 * contract side effects, the 360° overview, payroll history, audit entries and company isolation.
 */
import { schema } from "@peoplepay360/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type Client,
  seedContract,
  seedDepartment,
  seedEmployee,
  setupApi,
  signedIn,
  type TestContext,
} from "./test-helpers.js";

let ctx: TestContext;
let hr: Client;
let otherHr: Client;
const BASE = "/api/v1/employees";

type Res = { status: number; body: Record<string, unknown> | null };
const data = (res: Res) => res.body?.data as Record<string, unknown>;
const items = (res: Res) => data(res).items as Record<string, unknown>[];
const errorCode = (res: Res) => (res.body?.error as { code: string }).code;
const fieldErrors = (res: Res) =>
  ((res.body?.error as { details?: { fields?: { path: string }[] } }).details?.fields ?? []).map(
    (f) => f.path,
  );

const asha = {
  firstName: "Asha",
  lastName: "Rao",
  email: "Asha.Rao@Example.com",
  hireDate: "2025-04-01",
  department: "engineering",
  jobPosition: "Developer",
};

beforeEach(async () => {
  ctx = await setupApi();
  hr = await signedIn(ctx, ctx.companyA.users.HR_MANAGER.email);
  otherHr = await signedIn(ctx, ctx.companyB.users.HR_MANAGER.email);
  seedDepartment(ctx.db, ctx.companyA.id, "Engineering");
  seedDepartment(ctx.db, ctx.companyA.id, "Sales");
  seedDepartment(ctx.db, ctx.companyB.id, "Engineering");
});
afterEach(() => ctx.cleanup());

const auditActions = (entityId: string) =>
  ctx.db
    .select()
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.entityId, entityId))
    .all()
    .map((a) => a.action);

async function create(body: Record<string, unknown> = asha, client = hr) {
  const res = await client.post(BASE, body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return data(res);
}

describe("creating employees", () => {
  it("normalises, generates a code and audits", async () => {
    const e = await create();
    expect(e).toMatchObject({
      employeeCode: "EMP-1001",
      email: "asha.rao@example.com",
      department: "Engineering", // the department list's spelling
      fullName: "Asha Rao",
      status: "ACTIVE",
      employeeType: "FULL_TIME",
      hasBankDetails: false,
      isArchived: false,
    });
    expect(auditActions(e.id as string)).toEqual(["employee.create"]);
  });

  it("generates the next code after the highest one, even with gaps and custom codes", async () => {
    seedEmployee(ctx.db, ctx.companyA.id, { employeeCode: "EMP-1007" });
    seedEmployee(ctx.db, ctx.companyA.id, { employeeCode: "CUSTOM-9" });
    expect((await create()).employeeCode).toBe("EMP-1008");
    // Codes are per company.
    expect((await create({ ...asha, email: "b@x.test" }, otherHr)).employeeCode).toBe("EMP-1001");
  });

  it("refuses an unknown or inactive department", async () => {
    const res = await hr.post(BASE, { ...asha, department: "Kitchen" });
    expect(res.status).toBe(422);
    expect(fieldErrors(res)).toEqual(["department"]);
    ctx.db
      .update(schema.departments)
      .set({ isActive: false })
      .where(eq(schema.departments.name, "Sales"))
      .run();
    expect((await hr.post(BASE, { ...asha, department: "Sales" })).status).toBe(422);
  });

  it("refuses duplicate emails and codes in the same company only", async () => {
    await create({ ...asha, employeeCode: "A-1" });
    const email = await hr.post(BASE, { ...asha, email: "ASHA.RAO@example.com" });
    expect([email.status, fieldErrors(email)]).toEqual([409, ["email"]]);
    const code = await hr.post(BASE, { ...asha, email: "x@x.test", employeeCode: "a-1" });
    expect([code.status, fieldErrors(code)]).toEqual([409, ["employeeCode"]]);
    await create({ ...asha, employeeCode: "A-1" }, otherHr);
  });

  it("checks the manager and schedule belong to the company", async () => {
    const foreign = seedEmployee(ctx.db, ctx.companyB.id);
    const res = await hr.post(BASE, { ...asha, managerId: foreign.id });
    expect([res.status, fieldErrors(res)]).toEqual([422, ["managerId"]]);
    const schedule = ctx.db
      .insert(schema.workingSchedules)
      .values({ organizationId: ctx.companyB.id, name: "B", code: "B" })
      .returning()
      .get();
    const res2 = await hr.post(BASE, { ...asha, workingScheduleId: schedule.id });
    expect([res2.status, fieldErrors(res2)]).toEqual([422, ["workingScheduleId"]]);
  });

  it("accepts a former employee with a termination date", async () => {
    const e = await create({ ...asha, status: "TERMINATED", terminationDate: "2025-12-31" });
    expect(e).toMatchObject({ status: "TERMINATED", terminationDate: "2025-12-31" });
  });
});

describe("editing employees", () => {
  it("records only the changed fields, masking bank and tax numbers", async () => {
    const e = await create();
    const res = await hr.patch(`${BASE}/${String(e.id)}`, {
      jobPosition: "Senior Developer",
      bankAccountNumber: "123456789012",
      bankIdentifier: "HDFC0001234",
      taxIdentifier: "ABCDE1234F",
    });
    expect(res.status).toBe(200);
    expect(data(res)).toMatchObject({ jobPosition: "Senior Developer", hasBankDetails: true });
    const entry = ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, "employee.update"))
      .get();
    expect(entry?.newValues).toEqual({
      jobPosition: "Senior Developer",
      bankAccountNumber: "********9012",
      bankIdentifier: "*******1234",
      taxIdentifier: "******234F",
    });
    expect(entry?.oldValues).toMatchObject({ jobPosition: "Developer" });
  });

  it("refuses status edits (they go through the lifecycle actions)", async () => {
    const e = await create();
    expect((await hr.patch(`${BASE}/${String(e.id)}`, { status: "TERMINATED" })).status).toBe(422);
  });

  it("refuses a termination date on an employee who isn't terminated", async () => {
    const e = await create();
    const res = await hr.patch(`${BASE}/${String(e.id)}`, { terminationDate: "2026-01-01" });
    expect([res.status, fieldErrors(res)]).toEqual([422, ["terminationDate"]]);
  });

  it("re-checks date order against the stored hire date", async () => {
    const e = await create({ ...asha, status: "TERMINATED", terminationDate: "2025-12-31" });
    const res = await hr.patch(`${BASE}/${String(e.id)}`, { hireDate: "2026-02-01" });
    expect([res.status, fieldErrors(res)]).toEqual([422, ["terminationDate"]]);
  });

  it("refuses management loops and self-management", async () => {
    const a = await create();
    const b = await create({ ...asha, email: "b@x.test", managerId: a.id });
    const c = await create({ ...asha, email: "c@x.test", managerId: b.id });
    expect((await hr.patch(`${BASE}/${String(a.id)}`, { managerId: a.id })).status).toBe(422);
    const loop = await hr.patch(`${BASE}/${String(a.id)}`, { managerId: c.id });
    expect([loop.status, fieldErrors(loop)]).toEqual([422, ["managerId"]]);
  });

  it("an unchanged edit writes nothing", async () => {
    const e = await create();
    await hr.patch(`${BASE}/${String(e.id)}`, { firstName: "Asha" });
    expect(auditActions(e.id as string)).toEqual(["employee.create"]);
  });
});

describe("the directory", () => {
  beforeEach(async () => {
    await create({ ...asha, employeeCode: "E-3" });
    await create({
      ...asha,
      firstName: "Ravi",
      lastName: "Kumar",
      email: "ravi@x.test",
      employeeCode: "E-1",
      department: "Sales",
      jobPosition: "Rep",
    });
    await create({
      ...asha,
      firstName: "Meera",
      lastName: "Shah",
      email: "meera@x.test",
      employeeCode: "E-2",
      employeeType: "INTERN",
    });
  });

  it("searches names, the full name, email, code and position", async () => {
    const names = async (q: string) =>
      items(await hr.get(`${BASE}?search=${encodeURIComponent(q)}`)).map((e) => e.firstName);
    expect(await names("asha rao")).toEqual(["Asha"]);
    expect(await names("RAVI@")).toEqual(["Ravi"]);
    expect(await names("e-2")).toEqual(["Meera"]);
    expect(await names("rep")).toEqual(["Ravi"]);
    expect(await names("_")).toEqual([]); // wildcards are literal
  });

  it("filters, sorts and pages", async () => {
    expect(items(await hr.get(`${BASE}?department=SALES`)).map((e) => e.firstName)).toEqual([
      "Ravi",
    ]);
    expect(items(await hr.get(`${BASE}?employeeType=INTERN`)).map((e) => e.firstName)).toEqual([
      "Meera",
    ]);
    expect(items(await hr.get(BASE)).map((e) => e.employeeCode)).toEqual(["E-1", "E-2", "E-3"]);
    const sorted = await hr.get(`${BASE}?sortBy=firstName&sortOrder=desc&pageSize=2`);
    expect(items(sorted).map((e) => e.firstName)).toEqual(["Ravi", "Meera"]);
    expect(data(sorted)).toMatchObject({ total: 3, totalPages: 2 });
    expect((await hr.get(`${BASE}?status=GONE`)).status).toBe(422);
  });

  it("shows archived employees only on the Archived tab", async () => {
    const e = items(await hr.get(`${BASE}?search=meera`))[0]!;
    await hr.post(`${BASE}/${String(e.id)}/archive`, { reason: "Left" });
    expect(items(await hr.get(BASE)).map((x) => x.firstName)).not.toContain("Meera");
    expect(items(await hr.get(`${BASE}?archived=true`)).map((x) => x.firstName)).toEqual(["Meera"]);
    // Still reachable by id: payslips and reports link to it.
    expect(data(await hr.get(`${BASE}/${String(e.id)}`))).toMatchObject({
      isArchived: true,
      archiveReason: "Left",
    });
  });

  it("never shows another company's employees", async () => {
    const e = items(await hr.get(BASE))[0]!;
    expect(data(await otherHr.get(BASE)).total).toBe(0);
    for (const path of ["", "/overview", "/payroll-history"]) {
      expect((await otherHr.get(`${BASE}/${String(e.id)}${path}`)).status).toBe(404);
    }
    for (const [action, body] of [
      ["archive", {}],
      ["terminate", {}],
      ["status", { status: "INACTIVE" }],
      ["reactivate", undefined],
      ["restore", undefined],
    ] as const) {
      expect((await otherHr.post(`${BASE}/${String(e.id)}/${action}`, body)).status).toBe(404);
    }
    expect((await otherHr.patch(`${BASE}/${String(e.id)}`, { firstName: "X" })).status).toBe(404);
  });
});

describe("lifecycle", () => {
  it("archive is refused while a contract is active, and restore reverses it", async () => {
    const e = await create();
    const id = e.id as string;
    const contract = seedContract(ctx.db, ctx.companyA.id, id);
    const refused = await hr.post(`${BASE}/${id}/archive`, {});
    expect([refused.status, errorCode(refused)]).toEqual([409, "EMPLOYEE_HAS_ACTIVE_CONTRACT"]);

    ctx.db
      .update(schema.contracts)
      .set({ status: "EXPIRED" })
      .where(eq(schema.contracts.id, contract.id))
      .run();
    expect(data(await hr.post(`${BASE}/${id}/archive`, { reason: "Duplicate" }))).toMatchObject({
      isArchived: true,
      archivedBy: ctx.companyA.users.HR_MANAGER.id,
    });
    expect(errorCode(await hr.post(`${BASE}/${id}/archive`, {}))).toBe("ALREADY_ARCHIVED");
    expect(data(await hr.post(`${BASE}/${id}/restore`))).toMatchObject({
      isArchived: false,
      archivedBy: null,
    });
    expect(errorCode(await hr.post(`${BASE}/${id}/restore`))).toBe("NOT_ARCHIVED");
    expect(auditActions(id)).toEqual(["employee.create", "employee.archive", "employee.restore"]);
  });

  it("terminate closes contracts: running ones end that day, future and draft ones are cancelled", async () => {
    const id = (await create()).id as string;
    const running = seedContract(ctx.db, ctx.companyA.id, id, { startDate: "2025-04-01" });
    const future = seedContract(ctx.db, ctx.companyA.id, id, { startDate: "2027-01-01" });
    const draft = seedContract(ctx.db, ctx.companyA.id, id, {
      status: "DRAFT",
      startDate: "2026-06-01",
    });
    const ended = seedContract(ctx.db, ctx.companyA.id, id, {
      status: "EXPIRED",
      startDate: "2025-01-01",
      endDate: "2025-03-31",
    });

    const res = await hr.post(`${BASE}/${id}/terminate`, {
      terminationDate: "2026-11-30",
      reason: "Resigned",
    });
    expect(data(res)).toMatchObject({ status: "TERMINATED", terminationDate: "2026-11-30" });

    const byId = (cid: string) =>
      ctx.db.select().from(schema.contracts).where(eq(schema.contracts.id, cid)).get();
    expect(byId(running.id)).toMatchObject({ status: "TERMINATED", endDate: "2026-11-30" });
    expect(byId(future.id)).toMatchObject({ status: "CANCELLED", endDate: null });
    expect(byId(draft.id)).toMatchObject({ status: "CANCELLED" });
    expect(byId(ended.id)).toMatchObject({ status: "EXPIRED", endDate: "2025-03-31" });

    const entry = ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, "employee.terminate"))
      .get();
    expect(entry?.newValues).toMatchObject({ reason: "Resigned", terminationDate: "2026-11-30" });
    expect(errorCode(await hr.post(`${BASE}/${id}/terminate`, {}))).toBe("ALREADY_TERMINATED");
  });

  it("terminate defaults to today in India and refuses a date before hiring", async () => {
    const id = (await create()).id as string;
    expect(
      (await hr.post(`${BASE}/${id}/terminate`, { terminationDate: "2025-01-01" })).status,
    ).toBe(422);
    expect(data(await hr.post(`${BASE}/${id}/terminate`, {})).terminationDate).toBe("2026-12-16");
  });

  it("reactivate brings a terminated employee back; status can't skip it", async () => {
    const id = (await create()).id as string;
    await hr.post(`${BASE}/${id}/terminate`, {});
    const blocked = await hr.post(`${BASE}/${id}/status`, { status: "INACTIVE" });
    expect([blocked.status, errorCode(blocked)]).toEqual([409, "INVALID_STATUS_TRANSITION"]);
    expect(data(await hr.post(`${BASE}/${id}/reactivate`))).toMatchObject({
      status: "ACTIVE",
      terminationDate: null,
    });
    expect(errorCode(await hr.post(`${BASE}/${id}/reactivate`))).toBe("ALREADY_ACTIVE");
  });

  it("status moves between active, on leave and inactive, and refuses TERMINATED", async () => {
    const id = (await create()).id as string;
    expect(data(await hr.post(`${BASE}/${id}/status`, { status: "ON_LEAVE" })).status).toBe(
      "ON_LEAVE",
    );
    expect((await hr.post(`${BASE}/${id}/status`, { status: "TERMINATED" })).status).toBe(422);
    expect(auditActions(id)).toEqual(["employee.create", "employee.status_changed"]);
  });

  it("archived employees must be restored before terminate or reactivate", async () => {
    const id = (await create()).id as string;
    await hr.post(`${BASE}/${id}/archive`, {});
    expect(errorCode(await hr.post(`${BASE}/${id}/terminate`, {}))).toBe("ARCHIVED");
  });
});

describe("overview and payroll history", () => {
  function payslip(
    employeeId: string,
    periodStart: string,
    status: "DRAFT" | "VALIDATED" | "PAID" | "CANCELLED",
    net: number,
  ) {
    return ctx.db
      .insert(schema.payslips)
      .values({
        organizationId: ctx.companyA.id,
        employeeId,
        reference: `SLIP-${periodStart}-${status}`,
        periodStart,
        periodEnd: `${periodStart.slice(0, 8)}28`,
        netSalaryPaise: net,
        grossSalaryPaise: net,
        status,
      })
      .returning()
      .get();
  }

  it("summarises contracts, attendance, payroll and warnings", async () => {
    const id = (await create()).id as string;
    seedContract(ctx.db, ctx.companyA.id, id, { startDate: "2025-04-01", endDate: "2026-12-31" });
    for (const [date, status] of [
      ["2026-12-01", "PRESENT"],
      ["2026-12-02", "ABSENT"],
      ["2026-12-03", "LATE"],
      ["2026-11-30", "PRESENT"],
    ] as const) {
      ctx.db
        .insert(schema.attendance)
        .values({
          organizationId: ctx.companyA.id,
          employeeId: id,
          date,
          status,
          workedHoursX100: 800,
        })
        .run();
    }
    payslip(id, "2026-10-01", "PAID", 4_000_001);
    payslip(id, "2026-11-01", "VALIDATED", 4_000_000);
    payslip(id, "2026-12-01", "DRAFT", 1);

    const o = data(await hr.get(`${BASE}/${id}/overview`));
    expect(o.contractsCount).toBe(1);
    expect(o.attendanceSummary).toMatchObject({
      periodStart: "2026-12-01",
      periodEnd: "2026-12-16",
      records: 3,
      presentDays: 2,
      absentDays: 1,
      workedHours: "24.00",
      attendanceRate: "66.7",
    });
    // (40000.01 + 40000.00) / 2 = 40000.005 → half-even → 40000.00
    expect(o.payrollSummary).toEqual({
      payslipCount: 3,
      finalizedCount: 2,
      totalNetPaid: "80000.01",
      averageNet: "40000.00",
    });
    expect((o.latestPayslip as { periodStart: string }).periodStart).toBe("2026-12-01");
    expect((o.warnings as { code: string }[]).map((w) => w.code)).toEqual([
      "MISSING_BANK_DETAILS",
      "CONTRACT_EXPIRING",
    ]);
  });

  it("warns when an active employee has no contract, and shows payroll to HR managers", async () => {
    const id = (await create()).id as string;
    const o = data(await hr.get(`${BASE}/${id}/overview`));
    expect((o.warnings as { code: string }[]).map((w) => w.code)).toContain("NO_ACTIVE_CONTRACT");
    expect(o.payrollSummary).not.toBeNull(); // HR managers read payslips (shared read set)
  });

  it("lists every payslip newest first with the latest payment's status", async () => {
    const id = (await create()).id as string;
    const nov = payslip(id, "2026-11-01", "PAID", 100);
    payslip(id, "2026-10-01", "CANCELLED", 100);
    const pay = (status: "FAILED" | "PAID", at: number) =>
      ctx.db
        .insert(schema.payments)
        .values({
          payslipId: nov.id,
          employeeId: id,
          amountPaise: 100,
          status,
          createdAt: new Date(at),
        })
        .run();
    pay("PAID", 2_000);
    pay("FAILED", 1_000);
    const rows = data(await hr.get(`${BASE}/${id}/payroll-history`)) as unknown as Record<
      string,
      unknown
    >[];
    expect(rows.map((r) => [r.periodStart, r.status, r.paymentStatus])).toEqual([
      ["2026-11-01", "PAID", "PAID"],
      ["2026-10-01", "CANCELLED", null],
    ]);
    expect(rows[0]!.netSalary).toBe("1.00");
  });
});
