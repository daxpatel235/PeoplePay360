/**
 * Helpers shared by every service: safe text search, case-insensitive uniqueness checks and
 * company-scoped lookups. Each service still writes its own queries; these keep the rules identical.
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

/** SQL `LIMIT` / `OFFSET` for a page query. */
export function paging(query: { page: number; pageSize: number }) {
  return { limit: query.pageSize, offset: (query.page - 1) * query.pageSize };
}
