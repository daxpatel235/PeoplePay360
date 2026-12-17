/**
 * Schema invariants, checked for every table.
 * Company scoping, no cascading deletes into history, indexed lookups and the CHECK constraints.
 */
import { eq, getTableName, is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as schema from "./schema/index.js";
import { migratedDatabase } from "./test-helpers.js";

const tables: SQLiteTable[] = Object.values(schema).filter((value) => is(value, SQLiteTable));
const byName = new Map<string, SQLiteTable>(tables.map((t) => [getTableName(t), t]));

/**
 * Tables without `organization_id` and the parent column they are scoped through.
 * Adding a table forces a decision here: either it carries `organization_id`, or it is listed.
 */
const SCOPED_THROUGH_PARENT: Record<string, string> = {
  organizations: "id",
  user_roles: "user_id",
  sessions: "user_id",
  working_schedule_days: "working_schedule_id",
  time_off_allocations: "employee_id",
  time_off_requests: "employee_id",
  salary_rules: "salary_structure_id",
  payslip_lines: "payslip_id",
  payments: "payslip_id",
  email_delivery_logs: "payslip_id",
};

/** Parts that only exist inside their parent; the only foreign keys allowed to CASCADE. */
const CASCADE_ALLOWED = new Set([
  "user_roles.user_id",
  "sessions.user_id",
  "working_schedule_days.working_schedule_id",
  "payslip_lines.payslip_id",
]);

/** "Who did it" columns: shown, never filtered on, so they need no index. */
const ACTOR_COLUMNS = new Set([
  "archived_by",
  "corrected_by",
  "approved_by",
  "created_by",
  "validated_by",
  "paid_by",
]);

describe("schema invariants", () => {
  it("has every table of the data model", () => {
    expect(tables.length).toBe(29);
  });

  it.each(tables.map((t) => [getTableName(t), t] as const))(
    "%s is scoped to an organization",
    (name, table) => {
      const columns = getTableConfig(table).columns.map((c) => c.name);
      if (columns.includes("organization_id")) {
        const fk = getTableConfig(table).foreignKeys.find(
          (f) => f.reference().columns[0]?.name === "organization_id",
        );
        expect(fk && getTableName(fk.reference().foreignTable)).toBe("organizations");
        expect(
          getTableConfig(table).columns.find((c) => c.name === "organization_id")?.notNull,
        ).toBe(true);
      } else {
        const parentColumn = SCOPED_THROUGH_PARENT[name];
        expect(parentColumn, `${name} has no organization_id and no parent listed`).toBeDefined();
        expect(columns).toContain(parentColumn);
      }
    },
  );

  it("lists only real tables as scoped through a parent", () => {
    for (const name of Object.keys(SCOPED_THROUGH_PARENT)) expect(byName.has(name)).toBe(true);
  });

  it("never cascades a delete into history", () => {
    const cascading = tables.flatMap((table) =>
      getTableConfig(table)
        .foreignKeys.filter((fk) => fk.onDelete === "cascade")
        .map((fk) => `${getTableName(table)}.${fk.reference().columns[0]?.name ?? "?"}`),
    );
    expect(cascading.sort()).toEqual([...CASCADE_ALLOWED].sort());
  });

  it("indexes every foreign key used for lookups", () => {
    const missing: string[] = [];
    for (const table of tables) {
      const config = getTableConfig(table);
      const leading = new Set<string>();
      for (const ix of config.indexes) {
        if (ix.config.where) continue; // a partial index can't serve general lookups
        const first = ix.config.columns[0];
        if (first && "name" in first) leading.add(first.name);
      }
      for (const pk of config.primaryKeys) leading.add(pk.columns[0]?.name ?? "");
      for (const column of config.columns) if (column.primary) leading.add(column.name);
      for (const fk of config.foreignKeys) {
        const column = fk.reference().columns[0]?.name ?? "";
        if (!ACTOR_COLUMNS.has(column) && !leading.has(column))
          missing.push(`${config.name}.${column}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe("database constraints", () => {
  let fixture: ReturnType<typeof migratedDatabase>;
  beforeEach(() => {
    fixture = migratedDatabase();
  });
  afterEach(() => fixture.cleanup());

  function seed() {
    const { db } = fixture;
    const [org] = db
      .insert(schema.organizations)
      .values({ name: "Demo Co", slug: "demo" })
      .returning()
      .all();
    if (!org) throw new Error("no org");
    const [employee] = db
      .insert(schema.employees)
      .values({
        organizationId: org.id,
        employeeCode: "E001",
        firstName: "Asha",
        lastName: "Rao",
        email: "asha@example.com",
        hireDate: "2026-01-15",
        department: "Engineering",
        jobPosition: "Developer",
      })
      .returning()
      .all();
    if (!employee) throw new Error("no employee");
    return { org, employee };
  }

  it("fills ids, timestamps and defaults", () => {
    const { org, employee } = seed();
    expect(org.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(org.createdAt).toBeInstanceOf(Date);
    expect(employee.status).toBe("ACTIVE");
    expect(employee.isArchived).toBe(false);
  });

  it("rejects values outside an enum", () => {
    const { employee } = seed();
    expect(() =>
      fixture.sqlite.prepare("UPDATE employees SET status = 'FIRED' WHERE id = ?").run(employee.id),
    ).toThrow(/CHECK constraint failed: ck_employees_status/);
  });

  it.each(["2026-02-30", "2026-13-01", "15/01/2026", "2026-1-5", ""])(
    "rejects the date %j",
    (bad) => {
      const { employee } = seed();
      expect(() =>
        fixture.sqlite
          .prepare("UPDATE employees SET hire_date = ? WHERE id = ?")
          .run(bad, employee.id),
      ).toThrow(/CHECK constraint failed/);
    },
  );

  it("rejects a negative wage and an end date before the start", () => {
    const { org, employee } = seed();
    const base = {
      organizationId: org.id,
      employeeId: employee.id,
      contractNumber: "C-1",
      startDate: "2026-01-15",
      wagePaise: 3_000_000,
    };
    expect(() =>
      fixture.db
        .insert(schema.contracts)
        .values({ ...base, wagePaise: -1 })
        .run(),
    ).toThrow(/ck_contracts_wage/);
    expect(() =>
      fixture.db
        .insert(schema.contracts)
        .values({ ...base, endDate: "2026-01-14" })
        .run(),
    ).toThrow(/ck_contracts_date_order/);
    expect(() => fixture.db.insert(schema.contracts).values(base).run()).not.toThrow();
  });

  it("keeps one live attendance row per employee and day, but allows archived duplicates", () => {
    const { org, employee } = seed();
    const day = { organizationId: org.id, employeeId: employee.id, date: "2026-03-02" };
    const [first] = fixture.db.insert(schema.attendance).values(day).returning().all();
    expect(() => fixture.db.insert(schema.attendance).values(day).run()).toThrow(/UNIQUE/);

    fixture.db
      .update(schema.attendance)
      .set({ isArchived: true })
      .where(eq(schema.attendance.id, first?.id ?? ""))
      .run();
    expect(() => fixture.db.insert(schema.attendance).values(day).run()).not.toThrow();
  });

  it("keeps one live payslip per employee and period; cancelled ones don't block a re-run", () => {
    const { org, employee } = seed();
    const slip = (reference: string) => ({
      organizationId: org.id,
      employeeId: employee.id,
      reference,
      periodStart: "2026-03-01",
      periodEnd: "2026-03-31",
    });
    const [first] = fixture.db.insert(schema.payslips).values(slip("PS-1")).returning().all();
    expect(() => fixture.db.insert(schema.payslips).values(slip("PS-2")).run()).toThrow(/UNIQUE/);

    fixture.db
      .update(schema.payslips)
      .set({ status: "CANCELLED" })
      .where(eq(schema.payslips.id, first?.id ?? ""))
      .run();
    expect(() => fixture.db.insert(schema.payslips).values(slip("PS-2")).run()).not.toThrow();
  });

  it("refuses to delete an employee who has history", () => {
    const { org, employee } = seed();
    fixture.db
      .insert(schema.attendance)
      .values({ organizationId: org.id, employeeId: employee.id, date: "2026-03-02" })
      .run();
    expect(() =>
      fixture.db.delete(schema.employees).where(eq(schema.employees.id, employee.id)).run(),
    ).toThrow(/FOREIGN KEY/);
  });

  it("rejects a reference to another table's missing row", () => {
    expect(() =>
      fixture.db
        .insert(schema.departments)
        .values({ organizationId: "no-such-org", name: "Ops", code: "OPS" })
        .run(),
    ).toThrow(/FOREIGN KEY/);
  });

  it("stores emails lower-case and unique across organizations", () => {
    const { org } = seed();
    const user = { organizationId: org.id, passwordHash: "x", fullName: "A" };
    expect(() =>
      fixture.db
        .insert(schema.users)
        .values({ ...user, email: "Admin@Example.com" })
        .run(),
    ).toThrow(/ck_users_email_lower/);
    fixture.db
      .insert(schema.users)
      .values({ ...user, email: "admin@example.com" })
      .run();
    const [other] = fixture.db
      .insert(schema.organizations)
      .values({ name: "B", slug: "b" })
      .returning()
      .all();
    expect(() =>
      fixture.db
        .insert(schema.users)
        .values({ ...user, organizationId: other?.id ?? "", email: "admin@example.com" })
        .run(),
    ).toThrow(/UNIQUE/);
  });

  it("rejects unknown roles", () => {
    const { org } = seed();
    const [user] = fixture.db
      .insert(schema.users)
      .values({ organizationId: org.id, email: "u@example.com", passwordHash: "x", fullName: "U" })
      .returning()
      .all();
    expect(() =>
      fixture.sqlite
        .prepare("INSERT INTO user_roles (user_id, role, created_at) VALUES (?, 'SUPERUSER', 0)")
        .run(user?.id),
    ).toThrow(/ck_user_roles_role/);
    expect(() =>
      fixture.db
        .insert(schema.userRoles)
        .values({ userId: user?.id ?? "", role: "ADMIN" })
        .run(),
    ).not.toThrow();
  });

  it("round-trips JSON snapshots", () => {
    const { org, employee } = seed();
    const snapshot = { lines: [{ code: "BASIC", amount_paise: 3_000_000 }], warnings: [] };
    const [slip] = fixture.db
      .insert(schema.payslips)
      .values({
        organizationId: org.id,
        employeeId: employee.id,
        reference: "PS-9",
        periodStart: "2026-04-01",
        periodEnd: "2026-04-30",
        calculationSnapshot: snapshot,
      })
      .returning()
      .all();
    expect(slip?.calculationSnapshot).toEqual(snapshot);
  });
});
