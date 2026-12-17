/**
 * Response envelope helpers and typed request validation.
 * `page()` for lists; `jsonBody()` and `queryParams()` give the client the zod input, the handler the output.
 *
 * - Success: `{ data }`; lists: `{ data: { items, total, page, pageSize, totalPages } }`.
 * - The typed client sees the schema's *input* (decimal text), the handler gets its *output*
 *   (paise, milli, x100).
 */
import type { MiddlewareHandler } from "hono";
import { validator } from "hono/validator";
import type { z } from "zod";
import type { AppEnv } from "./context.js";

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function page<T>(
  items: T[],
  total: number,
  query: { page: number; pageSize: number },
): Page<T> {
  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

/** Validates the JSON body with a shared schema. A ZodError becomes a 422 with field details. */
export function jsonBody<S extends z.ZodType>(
  schema: S,
): MiddlewareHandler<AppEnv, string, { in: { json: z.input<S> }; out: { json: z.output<S> } }> {
  return validator("json", (value) => schema.parse(value)) as never;
}

type QueryInput<S extends z.ZodType> = { [K in keyof z.input<S>]?: string | string[] };

/** Validates the query string with a shared schema (numbers and booleans arrive as text). */
export function queryParams<S extends z.ZodType>(
  schema: S,
): MiddlewareHandler<
  AppEnv,
  string,
  { in: { query: QueryInput<S> }; out: { query: z.output<S> } }
> {
  return validator("query", (value) => schema.parse(value)) as never;
}
