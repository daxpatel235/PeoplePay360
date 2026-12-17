/**
 * Organization settings tables: departments, designations and locations.
 * Each is unique by name per company and can be deactivated (`is_active`) instead of deleted.
 */
import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { bool, id, organizationId, timestamps } from "./columns.js";

export const departments = sqliteTable(
  "departments",
  {
    id: id(),
    organizationId: organizationId(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    description: text("description"),
    managerName: text("manager_name"),
    isActive: bool("is_active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [uniqueIndex("uq_departments_org_name").on(t.organizationId, t.name)],
);

export const designations = sqliteTable(
  "designations",
  {
    id: id(),
    organizationId: organizationId(),
    title: text("title").notNull(),
    department: text("department").notNull(),
    level: text("level").notNull().default("Mid-Level"),
    description: text("description"),
    isActive: bool("is_active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [uniqueIndex("uq_designations_org_title").on(t.organizationId, t.title)],
);

export const locations = sqliteTable(
  "locations",
  {
    id: id(),
    organizationId: organizationId(),
    name: text("name").notNull(),
    address: text("address"),
    city: text("city").notNull(),
    state: text("state"),
    country: text("country").notNull().default("India"),
    postalCode: text("postal_code"),
    isHeadquarters: bool("is_headquarters").notNull().default(false),
    /** New: locations could not be retired in the old app. Inactive ones stay listed. */
    isActive: bool("is_active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [uniqueIndex("uq_locations_org_name").on(t.organizationId, t.name)],
);
