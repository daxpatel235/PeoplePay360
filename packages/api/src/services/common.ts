/**
 * Helpers shared by every service: safe text search (`%`, `_` matched literally), case-insensitive
 * duplicate checks with field errors, archive/restore column values, half-even integer division and
 * paging. Each service still writes its own company-scoped queries; these keep the rules identical.
 */
import { and, ne, or, sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { conflict } from "../errors.js";

/** `LIKE` pattern for a user's search text, with `%`, `_` and `\` matched literally. */
export function likePattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Any of the columns contains the search text (case-insensitive for ASCII, like SQLite's LIKE). */
export function searchAny(search: string | undefined, columns: SQLiteColumn[]): SQL | undefined {
  if (!search) return undefined;
  const pattern = likePattern(search);
  return or(...columns.map((column) => sql`${column} LIKE ${pattern} ESCAPE '\\'`));
}

/** Case-insensitive equality: "Engineering" and "engineering " are the same name. */
export function sameText(column: SQLiteColumn, value: string): SQL {
  return sql`lower(trim(${column})) = lower(trim(${value}))`;
}

/** Combines conditions, ignoring the undefined ones. */
export function where(...conditions: (SQL | undefined)[]): SQL | undefined {
  return and(...conditions.filter((c): c is SQL => c !== undefined));
}

/** Excludes the record being edited from a uniqueness check. */
export function notId(column: SQLiteColumn, id: string | undefined): SQL | undefined {
  return id ? ne(column, id) : undefined;
}

/** Throws a 409 with a field-level message when `taken` is true. */
export function assertFree(taken: boolean, field: string, message: string): void {
  if (taken) throw conflict(message, "CONFLICT", { fields: [{ path: field, message }] });
}

/** Columns set by archiving (old `archive_service.py`): reversible, never a DELETE. */
export function archiveValues(userId: string, now: Date, reason: string | null | undefined) {
  return {
    isArchived: true,
    archivedAt: now,
    archivedBy: userId,
    archiveReason: reason ?? null,
    updatedAt: now,
  };
}

/** Restoring clears the archive stamp; the audit log keeps the history of both moves. */
export function restoreValues(now: Date) {
  return {
    isArchived: false,
    archivedAt: null,
    archivedBy: null,
    archiveReason: null,
    updatedAt: now,
  };
}

export function assertArchivable(record: { isArchived: boolean }): void {
  if (record.isArchived) throw conflict("This record is already archived.", "ALREADY_ARCHIVED");
}

export function assertRestorable(record: { isArchived: boolean }): void {
  if (!record.isArchived) throw conflict("This record is not archived.", "NOT_ARCHIVED");
}

/** `numerator / denominator` rounded half-even, like Python's bare `Decimal.quantize()`. */
export function divHalfEven(numerator: number, denominator: number): number {
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  const sign = n < 0n !== d < 0n ? -1n : 1n;
  const a = n < 0n ? -n : n;
  const b = d < 0n ? -d : d;
  let q = a / b;
  const twice = (a % b) * 2n;
  if (twice > b || (twice === b && q % 2n === 1n)) q += 1n;
  return Number(sign * q);
}

/** SQL `LIMIT` / `OFFSET` for a page query. */
export function paging(query: { page: number; pageSize: number }) {
  return { limit: query.pageSize, offset: (query.page - 1) * query.pageSize };
}
