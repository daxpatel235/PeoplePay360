/**
 * Tables for tenants and access.
 * Organizations, users, user roles, sessions (signed-in devices) and the audit log.
 */
import { ROLE_NAMES, type RoleName } from "@peoplepay360/shared";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import {
  bool,
  createdAt,
  enumCheck,
  id,
  organizationId,
  timestamp,
  timestamps,
} from "./columns.js";

/** A tenant (company). Every root table points here through `organization_id`. */
export const organizations = sqliteTable(
  "organizations",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    isActive: bool("is_active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [uniqueIndex("uq_organizations_slug").on(t.slug)],
);

/**
 * A login. Emails are unique across the whole install (login needs no organization picker)
 * and are stored lower-case.
 */
export const users = sqliteTable(
  "users",
  {
    id: id(),
    organizationId: organizationId(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    isActive: bool("is_active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at"),
    /** Leave-approval routing: the manager this user reports to. */
    managedById: text("managed_by_id").references((): AnySQLiteColumn => users.id, {
      onDelete: "set null",
    }),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("uq_users_email").on(t.email),
    index("ix_users_organization").on(t.organizationId),
    index("ix_users_managed_by").on(t.managedById),
    check("ck_users_email_lower", sql.raw(`"email" = lower("email")`)),
  ],
);

/**
 * Role membership. The permission matrix itself lives in code (`packages/shared`), not in
 * tables: roles are fixed and there are no per-user overrides (OLD_APP_MAP §2).
 */
export const userRoles = sqliteTable(
  "user_roles",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<RoleName>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "pk_user_roles", columns: [t.userId, t.role] }),
    enumCheck("ck_user_roles_role", "role", ROLE_NAMES),
  ],
);

/**
 * A signed-in device (ADR 0005). The cookie holds a random token; only its SHA-256 is stored, so
 * a copy of the database can't be used to sign in. Scoped through the user.
 */
export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 (hex) of the cookie token. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at").notNull(),
    /** Absolute end of the session, whatever the activity. */
    expiresAt: timestamp("expires_at").notNull(),
    revokedAt: timestamp("revoked_at"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
  },
  (t) => [index("ix_sessions_user").on(t.userId)],
);

/** Append-only record of sensitive actions. Never updated, never deleted. */
export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: id(),
    organizationId: organizationId(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name"),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    oldValues: text("old_values", { mode: "json" }).$type<Record<string, unknown>>(),
    newValues: text("new_values", { mode: "json" }).$type<Record<string, unknown>>(),
    ipAddress: text("ip_address"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("ix_audit_logs_org_created").on(t.organizationId, t.createdAt),
    index("ix_audit_logs_entity").on(t.entityType, t.entityId),
    index("ix_audit_logs_user").on(t.userId),
    index("ix_audit_logs_action").on(t.action),
  ],
);
