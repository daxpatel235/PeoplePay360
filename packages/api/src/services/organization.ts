/**
 * Company profile, departments, designations and locations (old `routers/organization.py`).
 * New compared with the old app: edit and deactivate (it could only create), case-insensitive
 * duplicate checks with field messages, designations must name a real department, renames carry
 * over to current employees, and only one location can be the headquarters.
 */
import { schema, type Db } from "@peoplepay360/db";
import type {
  DepartmentCreate,
  DepartmentUpdate,
  DesignationCreate,
  DesignationUpdate,
  LocationCreate,
  LocationUpdate,
  OrganizationProfileUpdate,
} from "@peoplepay360/shared";
import { and, asc, count, desc, eq, ne } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { audit, changes } from "../audit.js";
import type { Scope } from "../context.js";
import { invalid, notFound } from "../errors.js";
import { assertFree, notId, paging, sameText, searchAny, where } from "./common.js";

const { organizations, departments, designations, locations, employees } = schema;

export interface LookupQuery {
  page: number;
  pageSize: number;
  search?: string | undefined;
  sortOrder: "asc" | "desc";
  /** Only active (true) or only inactive (false) records; all when missing. */
  active?: boolean | undefined;
}

// ---------------------------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------------------------

export function getProfile(db: Db, organizationId: string) {
  const org = db.select().from(organizations).where(eq(organizations.id, organizationId)).get();
  if (!org) throw notFound("Organization");
  return org;
}

export function updateProfile(db: Db, scope: Scope, body: OrganizationProfileUpdate, now: Date) {
  return db.transaction((tx) => {
    const before = getProfile(tx, scope.organizationId);
    const diff = changes(before, body);
    if (!diff) return before;
    const after = tx
      .update(organizations)
      .set({ ...body, updatedAt: now })
      .where(eq(organizations.id, scope.organizationId))
      .returning()
      .get();
    audit(
      tx,
      scope,
      { action: "organization.update", entityType: "Organization", entityId: before.id, ...diff },
      now,
    );
    return after;
  });
}

// ---------------------------------------------------------------------------------------------
// Employee counts (employees reference departments and designations by name, as in the old app)
// ---------------------------------------------------------------------------------------------

/** Current employees (not archived, not terminated) per value of a text column. */
function employeeCounts(db: Db, organizationId: string, column: SQLiteColumn): Map<string, number> {
  const rows = db
    .select({ name: column, n: count() })
    .from(employees)
    .where(
      and(
        eq(employees.organizationId, organizationId),
        eq(employees.isArchived, false),
        ne(employees.status, "TERMINATED"),
      ),
    )
    .groupBy(column)
    .all();
  // "Sales" and "sales" are one department: add their counts.
  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = String(r.name).toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + r.n);
  }
  return counts;
}

// ---------------------------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------------------------

type Department = typeof departments.$inferSelect;

function findDepartment(db: Db, organizationId: string, id: string): Department {
  const row = db
    .select()
    .from(departments)
    .where(and(eq(departments.id, id), eq(departments.organizationId, organizationId)))
    .get();
  if (!row) throw notFound("Department");
  return row;
}

function checkDepartmentFree(
  db: Db,
  organizationId: string,
  body: { name?: string; code?: string },
  id?: string,
) {
  const taken = (column: SQLiteColumn, value: string) =>
    db
      .select({ id: departments.id })
      .from(departments)
      .where(
        where(
          eq(departments.organizationId, organizationId),
          sameText(column, value),
          notId(departments.id, id),
        ),
      )
      .get() !== undefined;
  if (body.name)
    assertFree(
      taken(departments.name, body.name),
      "name",
      "Another department already has this name.",
    );
  if (body.code)
    assertFree(
      taken(departments.code, body.code),
      "code",
      "Another department already uses this code.",
    );
}

export function listDepartments(db: Db, organizationId: string, query: LookupQuery) {
  const filter = where(
    eq(departments.organizationId, organizationId),
    searchAny(query.search, [departments.name, departments.code, departments.managerName]),
    query.active === undefined ? undefined : eq(departments.isActive, query.active),
  );
  const total = db.select({ n: count() }).from(departments).where(filter).get()?.n ?? 0;
  const order = query.sortOrder === "desc" ? desc : asc;
  const rows = db
    .select()
    .from(departments)
    .where(filter)
    .orderBy(order(departments.name), asc(departments.id))
    .limit(paging(query).limit)
    .offset(paging(query).offset)
    .all();
  const counts = employeeCounts(db, organizationId, employees.department);
  return {
    items: rows.map((d) => ({ ...d, employeeCount: counts.get(d.name.toLowerCase()) ?? 0 })),
    total,
  };
}

export function getDepartment(db: Db, organizationId: string, id: string) {
  const d = findDepartment(db, organizationId, id);
  const counts = employeeCounts(db, organizationId, employees.department);
  return { ...d, employeeCount: counts.get(d.name.toLowerCase()) ?? 0 };
}

export function createDepartment(db: Db, scope: Scope, body: DepartmentCreate, now: Date) {
  return db.transaction((tx) => {
    checkDepartmentFree(tx, scope.organizationId, body);
    const row = tx
      .insert(departments)
      .values({ ...body, organizationId: scope.organizationId, createdAt: now, updatedAt: now })
      .returning()
      .get();
    audit(
      tx,
      scope,
      { action: "department.create", entityType: "Department", entityId: row.id, newValues: body },
      now,
    );
    return { ...row, employeeCount: 0 };
  });
}

/** A rename also renames the department on current employees and on its designations. */
export function updateDepartment(
  db: Db,
  scope: Scope,
  id: string,
  body: DepartmentUpdate,
  now: Date,
) {
  return db.transaction((tx) => {
    const before = findDepartment(tx, scope.organizationId, id);
    const diff = changes(before, body);
    if (!diff) return getDepartment(tx, scope.organizationId, id);
    checkDepartmentFree(tx, scope.organizationId, diff.newValues, id);
    tx.update(departments)
      .set({ ...body, updatedAt: now })
      .where(eq(departments.id, id))
      .run();

    let note: string | undefined;
    if (body.name !== undefined && body.name !== before.name) {
      const moved = renameText(tx, scope.organizationId, "department", before.name, body.name, now);
      tx.update(designations)
        .set({ department: body.name, updatedAt: now })
        .where(
          and(
            eq(designations.organizationId, scope.organizationId),
            sameText(designations.department, before.name),
          ),
        )
        .run();
      note = `Renamed; ${moved} employee record(s) moved to the new name.`;
    }
    audit(
      tx,
      scope,
      { action: "department.update", entityType: "Department", entityId: id, ...diff, note },
      now,
    );
    return getDepartment(tx, scope.organizationId, id);
  });
}

/** Inactive departments stay listed (and keep their employees) but aren't offered for new work. */
export function setDepartmentActive(
  db: Db,
  scope: Scope,
  id: string,
  isActive: boolean,
  now: Date,
) {
  return db.transaction((tx) => {
    const before = findDepartment(tx, scope.organizationId, id);
    if (before.isActive !== isActive) {
      tx.update(departments).set({ isActive, updatedAt: now }).where(eq(departments.id, id)).run();
      audit(
        tx,
        scope,
        {
          action: isActive ? "department.activate" : "department.deactivate",
          entityType: "Department",
          entityId: id,
        },
        now,
      );
    }
    return getDepartment(tx, scope.organizationId, id);
  });
}

/** Renames a text reference on the company's current (non-archived) employees. */
function renameText(
  db: Db,
  organizationId: string,
  field: "department" | "jobPosition",
  from: string,
  to: string,
  now: Date,
) {
  return db
    .update(employees)
    .set({ [field]: to, updatedAt: now })
    .where(
      and(
        eq(employees.organizationId, organizationId),
        eq(employees.isArchived, false),
        sameText(employees[field], from),
      ),
    )
    .run().changes;
}

// ---------------------------------------------------------------------------------------------
// Designations
// ---------------------------------------------------------------------------------------------

type Designation = typeof designations.$inferSelect;

function findDesignation(db: Db, organizationId: string, id: string): Designation {
  const row = db
    .select()
    .from(designations)
    .where(and(eq(designations.id, id), eq(designations.organizationId, organizationId)))
    .get();
  if (!row) throw notFound("Designation");
  return row;
}

/** The department as it is spelled in the company's list. It must exist and be active. */
function canonicalDepartment(db: Db, organizationId: string, name: string): string {
  const row = db
    .select()
    .from(departments)
    .where(and(eq(departments.organizationId, organizationId), sameText(departments.name, name)))
    .get();
  const message = !row
    ? "No department with this name. Create it first."
    : !row.isActive
      ? "This department is inactive."
      : null;
  if (message)
    throw invalid("Some fields need attention.", { fields: [{ path: "department", message }] });
  return row!.name;
}

function checkTitleFree(db: Db, organizationId: string, title: string, id?: string) {
  const taken =
    db
      .select({ id: designations.id })
      .from(designations)
      .where(
        where(
          eq(designations.organizationId, organizationId),
          sameText(designations.title, title),
          notId(designations.id, id),
        ),
      )
      .get() !== undefined;
  assertFree(taken, "title", "Another designation already has this title.");
}

export function listDesignations(
  db: Db,
  organizationId: string,
  query: LookupQuery & { department?: string | undefined },
) {
  const filter = where(
    eq(designations.organizationId, organizationId),
    searchAny(query.search, [designations.title, designations.department, designations.level]),
    query.department ? sameText(designations.department, query.department) : undefined,
    query.active === undefined ? undefined : eq(designations.isActive, query.active),
  );
  const total = db.select({ n: count() }).from(designations).where(filter).get()?.n ?? 0;
  const order = query.sortOrder === "desc" ? desc : asc;
  const rows = db
    .select()
    .from(designations)
    .where(filter)
    .orderBy(order(designations.title), asc(designations.id))
    .limit(paging(query).limit)
    .offset(paging(query).offset)
    .all();
  const counts = employeeCounts(db, organizationId, employees.jobPosition);
  return {
    items: rows.map((d) => ({ ...d, employeeCount: counts.get(d.title.toLowerCase()) ?? 0 })),
    total,
  };
}

export function getDesignation(db: Db, organizationId: string, id: string) {
  const d = findDesignation(db, organizationId, id);
  const counts = employeeCounts(db, organizationId, employees.jobPosition);
  return { ...d, employeeCount: counts.get(d.title.toLowerCase()) ?? 0 };
}

export function createDesignation(db: Db, scope: Scope, body: DesignationCreate, now: Date) {
  return db.transaction((tx) => {
    checkTitleFree(tx, scope.organizationId, body.title);
    const values = {
      ...body,
      department: canonicalDepartment(tx, scope.organizationId, body.department),
    };
    const row = tx
      .insert(designations)
      .values({ ...values, organizationId: scope.organizationId, createdAt: now, updatedAt: now })
      .returning()
      .get();
    audit(
      tx,
      scope,
      {
        action: "designation.create",
        entityType: "Designation",
        entityId: row.id,
        newValues: values,
      },
      now,
    );
    return { ...row, employeeCount: 0 };
  });
}

/** A new title is carried over to current employees' job position. */
export function updateDesignation(
  db: Db,
  scope: Scope,
  id: string,
  body: DesignationUpdate,
  now: Date,
) {
  return db.transaction((tx) => {
    const before = findDesignation(tx, scope.organizationId, id);
    const values = { ...body };
    if (values.department !== undefined) {
      // Same department in other letters: keep the stored spelling. Another one: it must exist.
      values.department =
        values.department.toLowerCase() === before.department.toLowerCase()
          ? before.department
          : canonicalDepartment(tx, scope.organizationId, values.department);
    }
    const diff = changes(before, values);
    if (!diff) return getDesignation(tx, scope.organizationId, id);
    if (diff.newValues.title) checkTitleFree(tx, scope.organizationId, diff.newValues.title, id);
    tx.update(designations)
      .set({ ...values, updatedAt: now })
      .where(eq(designations.id, id))
      .run();

    let note: string | undefined;
    if (values.title !== undefined && values.title !== before.title) {
      const moved = renameText(
        tx,
        scope.organizationId,
        "jobPosition",
        before.title,
        values.title,
        now,
      );
      note = `Renamed; ${moved} employee record(s) moved to the new title.`;
    }
    audit(
      tx,
      scope,
      { action: "designation.update", entityType: "Designation", entityId: id, ...diff, note },
      now,
    );
    return getDesignation(tx, scope.organizationId, id);
  });
}

export function setDesignationActive(
  db: Db,
  scope: Scope,
  id: string,
  isActive: boolean,
  now: Date,
) {
  return db.transaction((tx) => {
    const before = findDesignation(tx, scope.organizationId, id);
    if (before.isActive !== isActive) {
      if (isActive) canonicalDepartment(tx, scope.organizationId, before.department);
      tx.update(designations)
        .set({ isActive, updatedAt: now })
        .where(eq(designations.id, id))
        .run();
      audit(
        tx,
        scope,
        {
          action: isActive ? "designation.activate" : "designation.deactivate",
          entityType: "Designation",
          entityId: id,
        },
        now,
      );
    }
    return getDesignation(tx, scope.organizationId, id);
  });
}

// ---------------------------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------------------------

type Location = typeof locations.$inferSelect;

function findLocation(db: Db, organizationId: string, id: string): Location {
  const row = db
    .select()
    .from(locations)
    .where(and(eq(locations.id, id), eq(locations.organizationId, organizationId)))
    .get();
  if (!row) throw notFound("Location");
  return row;
}

function checkLocationFree(db: Db, organizationId: string, name: string, id?: string) {
  const taken =
    db
      .select({ id: locations.id })
      .from(locations)
      .where(
        where(
          eq(locations.organizationId, organizationId),
          sameText(locations.name, name),
          notId(locations.id, id),
        ),
      )
      .get() !== undefined;
  assertFree(taken, "name", "Another location already has this name.");
}

/** Makes `id` the only headquarters of the company. */
function moveHeadquarters(db: Db, organizationId: string, id: string, now: Date) {
  db.update(locations)
    .set({ isHeadquarters: false, updatedAt: now })
    .where(
      and(
        eq(locations.organizationId, organizationId),
        eq(locations.isHeadquarters, true),
        ne(locations.id, id),
      ),
    )
    .run();
}

export function listLocations(db: Db, organizationId: string, query: LookupQuery) {
  const filter = where(
    eq(locations.organizationId, organizationId),
    searchAny(query.search, [locations.name, locations.city, locations.state]),
    query.active === undefined ? undefined : eq(locations.isActive, query.active),
  );
  const total = db.select({ n: count() }).from(locations).where(filter).get()?.n ?? 0;
  const order = query.sortOrder === "desc" ? desc : asc;
  const items = db
    .select()
    .from(locations)
    .where(filter)
    .orderBy(desc(locations.isHeadquarters), order(locations.name), asc(locations.id))
    .limit(paging(query).limit)
    .offset(paging(query).offset)
    .all();
  return { items, total };
}

export const getLocation = findLocation;

export function createLocation(db: Db, scope: Scope, body: LocationCreate, now: Date) {
  return db.transaction((tx) => {
    checkLocationFree(tx, scope.organizationId, body.name);
    const row = tx
      .insert(locations)
      .values({ ...body, organizationId: scope.organizationId, createdAt: now, updatedAt: now })
      .returning()
      .get();
    if (row.isHeadquarters) moveHeadquarters(tx, scope.organizationId, row.id, now);
    audit(
      tx,
      scope,
      { action: "location.create", entityType: "Location", entityId: row.id, newValues: body },
      now,
    );
    return row;
  });
}

export function updateLocation(db: Db, scope: Scope, id: string, body: LocationUpdate, now: Date) {
  return db.transaction((tx) => {
    const before = findLocation(tx, scope.organizationId, id);
    const diff = changes(before, body);
    if (!diff) return before;
    if (diff.newValues.name) checkLocationFree(tx, scope.organizationId, diff.newValues.name, id);
    if (body.isHeadquarters && !before.isActive) {
      throw invalid("Some fields need attention.", {
        fields: [
          { path: "isHeadquarters", message: "An inactive location can't be the headquarters." },
        ],
      });
    }
    const after = tx
      .update(locations)
      .set({ ...body, updatedAt: now })
      .where(eq(locations.id, id))
      .returning()
      .get();
    if (body.isHeadquarters) moveHeadquarters(tx, scope.organizationId, id, now);
    audit(
      tx,
      scope,
      { action: "location.update", entityType: "Location", entityId: id, ...diff },
      now,
    );
    return after;
  });
}

/** The headquarters can't be deactivated: mark another location as headquarters first. */
export function setLocationActive(db: Db, scope: Scope, id: string, isActive: boolean, now: Date) {
  return db.transaction((tx) => {
    const before = findLocation(tx, scope.organizationId, id);
    if (before.isActive === isActive) return before;
    if (!isActive && before.isHeadquarters) {
      throw invalid(
        "The headquarters can't be deactivated. Mark another location as headquarters first.",
      );
    }
    const after = tx
      .update(locations)
      .set({ isActive, updatedAt: now })
      .where(eq(locations.id, id))
      .returning()
      .get();
    audit(
      tx,
      scope,
      {
        action: isActive ? "location.activate" : "location.deactivate",
        entityType: "Location",
        entityId: id,
      },
      now,
    );
    return after;
  });
}
