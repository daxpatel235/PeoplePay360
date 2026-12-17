/**
 * Tests for the organization module: profile, departments, designations and locations, including
 * duplicate checks, renames carried to employees, one headquarters, audit entries and the second
 * company that must stay invisible.
 */
import { schema } from "@peoplepay360/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Client, setupApi, signedIn, type TestContext } from "./test-helpers.js";

let ctx: TestContext;
let hr: Client;
let admin: Client;
let otherHr: Client;
const BASE = "/api/v1/organization";

beforeEach(async () => {
  ctx = await setupApi();
  hr = await signedIn(ctx, ctx.companyA.users.HR_MANAGER.email);
  admin = await signedIn(ctx, ctx.companyA.users.ADMIN.email);
  otherHr = await signedIn(ctx, ctx.companyB.users.HR_MANAGER.email);
});
afterEach(() => ctx.cleanup());

const data = (res: { body: Record<string, unknown> | null }) =>
  res.body?.data as Record<string, unknown>;
const items = (res: { body: Record<string, unknown> | null }) =>
  data(res).items as Record<string, unknown>[];
const fieldErrors = (res: { body: Record<string, unknown> | null }) =>
  ((res.body?.error as { details?: { fields?: { path: string }[] } }).details?.fields ?? []).map(
    (f) => f.path,
  );

function addEmployee(organizationId: string, n: number, department: string, jobPosition: string) {
  ctx.db
    .insert(schema.employees)
    .values({
      organizationId,
      employeeCode: `E${n}`,
      firstName: "Asha",
      lastName: `Rao ${n}`,
      email: `asha${n}@example.test`,
      hireDate: "2025-01-01",
      department,
      jobPosition,
    })
    .run();
}

function auditActions(entityId: string) {
  return ctx.db
    .select()
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.entityId, entityId))
    .all()
    .map((a) => a.action);
}

describe("organization profile", () => {
  it("shows the caller's own company to any signed-in user", async () => {
    const user = await signedIn(ctx, ctx.companyA.users.USER.email);
    const res = await user.get(`${BASE}/profile`);
    expect(res.status).toBe(200);
    expect(data(res)).toMatchObject({ id: ctx.companyA.id, name: "Alpha Traders", slug: "alpha" });
  });

  it("renames the company, keeps the slug and audits the change", async () => {
    const res = await hr.patch(`${BASE}/profile`, { name: "  Alpha Traders Pvt Ltd " });
    expect(res.status).toBe(200);
    expect(data(res)).toMatchObject({ name: "Alpha Traders Pvt Ltd", slug: "alpha" });
    expect(auditActions(ctx.companyA.id)).toContain("organization.update");
    expect(data(await otherHr.get(`${BASE}/profile`)).name).toBe("Beta Exports");
  });

  it("refuses a blank name and unknown keys", async () => {
    expect((await hr.patch(`${BASE}/profile`, { name: " " })).status).toBe(422);
    expect((await hr.patch(`${BASE}/profile`, { slug: "x" })).status).toBe(422);
  });
});

describe("departments", () => {
  it("creates, lists with employee counts, and audits", async () => {
    const created = await hr.post(`${BASE}/departments`, { name: "Engineering", code: "ENG" });
    expect(created.status).toBe(201);
    const id = data(created).id as string;
    addEmployee(ctx.companyA.id, 1, "Engineering", "Developer");
    addEmployee(ctx.companyA.id, 2, "engineering", "Developer");

    const list = await hr.get(`${BASE}/departments`);
    expect(list.status).toBe(200);
    expect(data(list)).toMatchObject({ total: 1, page: 1, totalPages: 1 });
    expect(items(list)[0]).toMatchObject({ name: "Engineering", employeeCount: 2, isActive: true });
    expect(auditActions(id)).toEqual(["department.create"]);
  });

  it("doesn't count terminated or archived employees", async () => {
    await hr.post(`${BASE}/departments`, { name: "Sales", code: "SAL" });
    addEmployee(ctx.companyA.id, 1, "Sales", "Rep");
    addEmployee(ctx.companyA.id, 2, "Sales", "Rep");
    addEmployee(ctx.companyA.id, 3, "Sales", "Rep");
    ctx.db
      .update(schema.employees)
      .set({ status: "TERMINATED" })
      .where(eq(schema.employees.employeeCode, "E2"))
      .run();
    ctx.db
      .update(schema.employees)
      .set({ isArchived: true })
      .where(eq(schema.employees.employeeCode, "E3"))
      .run();
    expect(items(await hr.get(`${BASE}/departments`))[0]!.employeeCount).toBe(1);
  });

  it("refuses duplicate names and codes, ignoring case and spaces", async () => {
    await hr.post(`${BASE}/departments`, { name: "Engineering", code: "ENG" });
    const sameName = await hr.post(`${BASE}/departments`, { name: " engineering ", code: "X" });
    expect(sameName.status).toBe(409);
    expect(fieldErrors(sameName)).toEqual(["name"]);
    const sameCode = await hr.post(`${BASE}/departments`, { name: "Other", code: "eng" });
    expect(sameCode.status).toBe(409);
    expect(fieldErrors(sameCode)).toEqual(["code"]);
  });

  it("lets another company reuse the same name", async () => {
    await hr.post(`${BASE}/departments`, { name: "Engineering", code: "ENG" });
    expect(
      (await otherHr.post(`${BASE}/departments`, { name: "Engineering", code: "ENG" })).status,
    ).toBe(201);
  });

  it("renames the department on current employees and designations", async () => {
    const id = data(await hr.post(`${BASE}/departments`, { name: "Engg", code: "ENG" }))
      .id as string;
    await hr.post(`${BASE}/designations`, { title: "Developer", department: "Engg" });
    addEmployee(ctx.companyA.id, 1, "Engg", "Developer");
    addEmployee(ctx.companyB.id, 2, "Engg", "Developer");

    const res = await hr.patch(`${BASE}/departments/${id}`, { name: "Engineering" });
    expect(res.status).toBe(200);
    expect(data(res)).toMatchObject({ name: "Engineering", employeeCount: 1 });
    const departments = ctx.db
      .select()
      .from(schema.employees)
      .all()
      .map((e) => [e.organizationId, e.department]);
    expect(departments).toContainEqual([ctx.companyA.id, "Engineering"]);
    expect(departments).toContainEqual([ctx.companyB.id, "Engg"]); // the other company is untouched
    expect(items(await hr.get(`${BASE}/designations`))[0]!.department).toBe("Engineering");

    const entry = ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, "department.update"))
      .get();
    expect(entry).toMatchObject({
      oldValues: { name: "Engg" },
      newValues: { name: "Engineering" },
    });
    expect(entry?.note).toContain("1 employee record");
  });

  it("an edit with no change writes no audit entry", async () => {
    const id = data(await hr.post(`${BASE}/departments`, { name: "Ops", code: "OPS" }))
      .id as string;
    expect((await hr.patch(`${BASE}/departments/${id}`, { name: "Ops" })).status).toBe(200);
    expect(auditActions(id)).toEqual(["department.create"]);
  });

  it("deactivates and reactivates, and filters by active", async () => {
    const id = data(await hr.post(`${BASE}/departments`, { name: "Ops", code: "OPS" }))
      .id as string;
    await hr.post(`${BASE}/departments`, { name: "Sales", code: "SAL" });
    const off = await hr.post(`${BASE}/departments/${id}/active`, { isActive: false });
    expect(data(off).isActive).toBe(false);
    expect(items(await hr.get(`${BASE}/departments?active=true`)).map((d) => d.name)).toEqual([
      "Sales",
    ]);
    expect(items(await hr.get(`${BASE}/departments?active=false`)).map((d) => d.name)).toEqual([
      "Ops",
    ]);
    await hr.post(`${BASE}/departments/${id}/active`, { isActive: true });
    expect(auditActions(id)).toEqual([
      "department.create",
      "department.deactivate",
      "department.activate",
    ]);
  });

  it("searches, sorts and pages", async () => {
    for (const [name, code] of [
      ["Sales", "SAL"],
      ["Engineering", "ENG"],
      ["Support", "SUP"],
    ] as const) {
      await hr.post(`${BASE}/departments`, { name, code });
    }
    expect(items(await hr.get(`${BASE}/departments?search=su`)).map((d) => d.name)).toEqual([
      "Support",
    ]);
    expect(items(await hr.get(`${BASE}/departments?search=%25`))).toEqual([]); // % is literal
    const desc = await hr.get(`${BASE}/departments?sortOrder=desc&pageSize=2&page=1`);
    expect(items(desc).map((d) => d.name)).toEqual(["Support", "Sales"]);
    expect(data(desc)).toMatchObject({ total: 3, totalPages: 2 });
  });

  it("is invisible and unchangeable for another company", async () => {
    const id = data(await hr.post(`${BASE}/departments`, { name: "Ops", code: "OPS" }))
      .id as string;
    expect(items(await otherHr.get(`${BASE}/departments`))).toEqual([]);
    expect((await otherHr.get(`${BASE}/departments/${id}`)).status).toBe(404);
    expect((await otherHr.patch(`${BASE}/departments/${id}`, { name: "Hacked" })).status).toBe(404);
    expect(
      (await otherHr.post(`${BASE}/departments/${id}/active`, { isActive: false })).status,
    ).toBe(404);
    expect(data(await hr.get(`${BASE}/departments/${id}`))).toMatchObject({
      name: "Ops",
      isActive: true,
    });
  });

  it("is read-only for the payroll manager", async () => {
    const payroll = await signedIn(ctx, ctx.companyA.users.HR_PAYROLL_MANAGER.email);
    expect((await payroll.get(`${BASE}/departments`)).status).toBe(200);
    expect((await payroll.post(`${BASE}/departments`, { name: "X", code: "X" })).status).toBe(403);
  });
});

describe("designations", () => {
  beforeEach(async () => {
    await hr.post(`${BASE}/departments`, { name: "Engineering", code: "ENG" });
  });

  it("must name an existing, active department (stored in its spelling)", async () => {
    const ok = await hr.post(`${BASE}/designations`, {
      title: "Developer",
      department: " engineering",
    });
    expect(ok.status).toBe(201);
    expect(data(ok)).toMatchObject({ department: "Engineering", level: "Mid-Level" });

    const missing = await hr.post(`${BASE}/designations`, { title: "Chef", department: "Kitchen" });
    expect(missing.status).toBe(422);
    expect(fieldErrors(missing)).toEqual(["department"]);

    const dept = items(await hr.get(`${BASE}/departments`))[0]!;
    await hr.post(`${BASE}/departments/${String(dept.id)}/active`, { isActive: false });
    expect(
      (await hr.post(`${BASE}/designations`, { title: "Tester", department: "Engineering" }))
        .status,
    ).toBe(422);
  });

  it("can't use another company's department", async () => {
    await otherHr.post(`${BASE}/departments`, { name: "Kitchen", code: "KIT" });
    expect(
      (await hr.post(`${BASE}/designations`, { title: "Chef", department: "Kitchen" })).status,
    ).toBe(422);
  });

  it("refuses duplicate titles and renames employees' job position", async () => {
    const id = data(
      await hr.post(`${BASE}/designations`, { title: "Dev", department: "Engineering" }),
    ).id as string;
    expect(
      (await hr.post(`${BASE}/designations`, { title: "DEV", department: "Engineering" })).status,
    ).toBe(409);
    addEmployee(ctx.companyA.id, 1, "Engineering", "Dev");
    const res = await hr.patch(`${BASE}/designations/${id}`, {
      title: "Developer",
      level: "Senior",
    });
    expect(data(res)).toMatchObject({ title: "Developer", level: "Senior", employeeCount: 1 });
    expect(ctx.db.select().from(schema.employees).get()?.jobPosition).toBe("Developer");
    expect(auditActions(id)).toEqual(["designation.create", "designation.update"]);
  });

  it("filters by department, and another company sees nothing", async () => {
    await hr.post(`${BASE}/departments`, { name: "Sales", code: "SAL" });
    await hr.post(`${BASE}/designations`, { title: "Dev", department: "Engineering" });
    const rep = data(await hr.post(`${BASE}/designations`, { title: "Rep", department: "Sales" }))
      .id as string;
    expect(
      items(await hr.get(`${BASE}/designations?department=sales`)).map((d) => d.title),
    ).toEqual(["Rep"]);
    expect(items(await otherHr.get(`${BASE}/designations`))).toEqual([]);
    expect((await otherHr.patch(`${BASE}/designations/${rep}`, { title: "X" })).status).toBe(404);
  });

  it("can't be reactivated while its department is inactive", async () => {
    const id = data(
      await hr.post(`${BASE}/designations`, { title: "Dev", department: "Engineering" }),
    ).id as string;
    await hr.post(`${BASE}/designations/${id}/active`, { isActive: false });
    const dept = items(await hr.get(`${BASE}/departments`))[0]!;
    await hr.post(`${BASE}/departments/${String(dept.id)}/active`, { isActive: false });
    expect((await hr.post(`${BASE}/designations/${id}/active`, { isActive: true })).status).toBe(
      422,
    );
  });
});

describe("locations", () => {
  it("defaults to India and keeps one headquarters", async () => {
    const a = await admin.post(`${BASE}/locations`, {
      name: "Mumbai HQ",
      city: "Mumbai",
      isHeadquarters: true,
    });
    expect(data(a)).toMatchObject({ country: "India", isHeadquarters: true, isActive: true });
    const b = await admin.post(`${BASE}/locations`, {
      name: "Pune",
      city: "Pune",
      isHeadquarters: true,
    });
    expect(data(b).isHeadquarters).toBe(true);
    const list = items(await admin.get(`${BASE}/locations`));
    expect(list.filter((l) => l.isHeadquarters).map((l) => l.name)).toEqual(["Pune"]);
    expect(list[0]!.name).toBe("Pune"); // the headquarters is listed first
  });

  it("refuses to deactivate the headquarters or make an inactive location the headquarters", async () => {
    const hq = data(
      await hr.post(`${BASE}/locations`, { name: "HQ", city: "Mumbai", isHeadquarters: true }),
    ).id as string;
    const branch = data(await hr.post(`${BASE}/locations`, { name: "Branch", city: "Pune" }))
      .id as string;
    expect((await hr.post(`${BASE}/locations/${hq}/active`, { isActive: false })).status).toBe(422);
    await hr.post(`${BASE}/locations/${branch}/active`, { isActive: false });
    expect((await hr.patch(`${BASE}/locations/${branch}`, { isHeadquarters: true })).status).toBe(
      422,
    );
    expect(auditActions(branch)).toEqual(["location.create", "location.deactivate"]);
  });

  it("moving the headquarters in one company leaves the other alone", async () => {
    await otherHr.post(`${BASE}/locations`, {
      name: "Beta HQ",
      city: "Delhi",
      isHeadquarters: true,
    });
    await hr.post(`${BASE}/locations`, { name: "Alpha HQ", city: "Mumbai", isHeadquarters: true });
    expect(items(await otherHr.get(`${BASE}/locations`))[0]).toMatchObject({
      name: "Beta HQ",
      isHeadquarters: true,
    });
  });

  it("refuses duplicate names and hides other companies' locations", async () => {
    const id = data(await hr.post(`${BASE}/locations`, { name: "Mumbai", city: "Mumbai" }))
      .id as string;
    expect((await hr.post(`${BASE}/locations`, { name: "MUMBAI", city: "Mumbai" })).status).toBe(
      409,
    );
    expect((await otherHr.get(`${BASE}/locations/${id}`)).status).toBe(404);
    expect((await otherHr.patch(`${BASE}/locations/${id}`, { city: "X" })).status).toBe(404);
    const edited = await hr.patch(`${BASE}/locations/${id}`, { postalCode: "400001", state: "" });
    expect(data(edited)).toMatchObject({ postalCode: "400001", state: null });
  });
});
