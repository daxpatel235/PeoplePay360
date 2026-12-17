/**
 * Append-only audit log (old `services/audit_service.py`): who did what to which record, and when.
 * Secrets never enter it; bank account, IFSC and PAN keep only their last four characters.
 */
import { schema, type Db } from "@peoplepay360/db";
import { and, count, desc, eq } from "drizzle-orm";
import type { Scope } from "./context.js";

const { auditLogs } = schema;

/** Any key containing one of these is replaced by "***". */
const SECRET_PARTS = ["password", "token", "secret", "apikey", "api_key", "hash"];
/** Identifiers worth recognising but not reading in full. */
const MASKED_KEYS = new Set([
  "bankaccountnumber",
  "bank_account_number",
  "taxidentifier",
  "tax_identifier",
  "bankidentifier",
  "bank_identifier",
]);

function mask(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  const text = String(value);
  return text.length > 4 ? "*".repeat(text.length - 4) + text.slice(-4) : "****";
}

function scrubValue(key: string, value: unknown): unknown {
  const k = key.toLowerCase();
  if (SECRET_PARTS.some((part) => k.includes(part))) return "***";
  if (MASKED_KEYS.has(k)) return mask(value);
  if (Array.isArray(value)) return value.map((v) => scrubValue(key, v));
  if (value instanceof Date) return value.toISOString();
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k2, v]) => [k2, scrubValue(k2, v)]));
  }
  return value;
}

export function scrub(
  values: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!values || Object.keys(values).length === 0) return null;
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, scrubValue(k, v)]));
}

export interface AuditEntry {
  action: string;
  entityType?: string;
  entityId?: string;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  note?: string;
}

export function audit(db: Db, scope: Scope, entry: AuditEntry, now: Date): void {
  db.insert(auditLogs)
    .values({
      organizationId: scope.organizationId,
      userId: scope.userId,
      actorName: scope.actorName,
      action: entry.action,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      oldValues: scrub(entry.oldValues),
      newValues: scrub(entry.newValues),
      ipAddress: scope.ipAddress,
      note: entry.note ?? null,
      createdAt: now,
    })
    .run();
}

/** Only the fields that changed, before and after, for an update's audit entry. */
export function changes<T extends Record<string, unknown>>(
  before: T,
  after: Partial<T>,
): { oldValues: Partial<T>; newValues: Partial<T> } | null {
  const oldValues: Partial<T> = {};
  const newValues: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    const a = before[key];
    const b = after[key];
    const same = a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
    if (!same && b !== undefined) {
      oldValues[key] = a;
      newValues[key] = b as T[keyof T];
    }
  }
  return Object.keys(newValues).length === 0 ? null : { oldValues, newValues };
}

export function listAuditLogs(
  db: Db,
  organizationId: string,
  query: {
    page: number;
    pageSize: number;
    action?: string;
    entityType?: string;
    entityId?: string;
  },
) {
  const conditions = [eq(auditLogs.organizationId, organizationId)];
  if (query.action) conditions.push(eq(auditLogs.action, query.action));
  if (query.entityType) conditions.push(eq(auditLogs.entityType, query.entityType));
  if (query.entityId) conditions.push(eq(auditLogs.entityId, query.entityId));
  const where = and(...conditions);
  const total = db.select({ n: count() }).from(auditLogs).where(where).get()?.n ?? 0;
  const items = db
    .select()
    .from(auditLogs)
    .where(where)
    .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize)
    .all();
  return { items, total };
}
