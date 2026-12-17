/**
 * API errors and the single error handler: every failure becomes `{ error: { code, message, details } }`.
 * zod, payroll, SQLite and HTTP errors map to fitting statuses; unknown errors are logged, never leaked.
 */
import { DecimalError } from "@peoplepay360/shared";
import { PayrollError } from "@peoplepay360/payroll";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";

export type ErrorDetails = Record<string, unknown> | unknown[];

export class ApiError extends Error {
  override name = "ApiError";
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly details?: ErrorDetails,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: ErrorDetails) =>
  new ApiError(400, "BAD_REQUEST", message, details);
export const unauthenticated = (message = "Please sign in.") =>
  new ApiError(401, "UNAUTHENTICATED", message);
export const forbidden = (
  message = "You don't have permission to do that.",
  details?: ErrorDetails,
) => new ApiError(403, "FORBIDDEN", message, details);
export const notFound = (what = "Record") => new ApiError(404, "NOT_FOUND", `${what} not found.`);
export const conflict = (message: string, code = "CONFLICT", details?: ErrorDetails) =>
  new ApiError(409, code, message, details);
export const invalid = (message: string, details?: ErrorDetails) =>
  new ApiError(422, "VALIDATION_ERROR", message, details);
export const tooManyRequests = (message: string, retryAfterSeconds: number) =>
  new ApiError(429, "RATE_LIMITED", message, { retryAfterSeconds });

/** HTTP status for each payroll engine error code (same as the old app). */
const PAYROLL_STATUS: Record<string, ContentfulStatusCode> = {
  FORMULA_ERROR: 422,
  INVALID_SALARY_RULE: 422,
  VALIDATION_ERROR: 422,
  NO_APPLICABLE_CONTRACT: 409,
  CONCURRENT_CONTRACTS: 409,
};

export interface ErrorBody {
  error: { code: string; message: string; details?: ErrorDetails };
}

interface Classified {
  status: ContentfulStatusCode;
  body: ErrorBody;
  /** Unexpected: worth logging with the stack. */
  unexpected: boolean;
}

function sqliteCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && code.startsWith("SQLITE_") ? code : null;
}

export function classifyError(error: unknown): Classified {
  const make = (
    status: ContentfulStatusCode,
    code: string,
    message: string,
    details?: ErrorDetails,
    unexpected = false,
  ) => ({
    status,
    body: { error: details === undefined ? { code, message } : { code, message, details } },
    unexpected,
  });

  if (error instanceof ApiError)
    return make(error.status, error.code, error.message, error.details);

  if (error instanceof ZodError) {
    return make(422, "VALIDATION_ERROR", "Some fields need attention.", {
      fields: error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message,
      })),
    } as Record<string, unknown>);
  }

  if (error instanceof PayrollError) {
    return make(PAYROLL_STATUS[error.code] ?? 422, error.code, error.message, error.details);
  }

  if (error instanceof DecimalError) return make(422, "VALIDATION_ERROR", error.message);

  if (error instanceof HTTPException) {
    // Malformed JSON bodies and the body-size limit come through here.
    const status = error.status as ContentfulStatusCode;
    const code =
      status === 413 ? "PAYLOAD_TOO_LARGE" : status === 400 ? "BAD_REQUEST" : "HTTP_ERROR";
    return make(status, code, error.message || "Bad request.");
  }

  // Database constraints are the last line of defence; services check first with clear messages.
  const sqlite = sqliteCode(error);
  if (sqlite === "SQLITE_CONSTRAINT_UNIQUE" || sqlite === "SQLITE_CONSTRAINT_PRIMARYKEY") {
    return make(409, "CONFLICT", "That value is already in use.");
  }
  if (sqlite === "SQLITE_CONSTRAINT_FOREIGNKEY") {
    return make(409, "CONFLICT", "This record is linked to others and can't be changed that way.");
  }
  if (sqlite === "SQLITE_CONSTRAINT_CHECK" || sqlite === "SQLITE_CONSTRAINT_NOTNULL") {
    return make(422, "VALIDATION_ERROR", "A value is not allowed.");
  }
  if (sqlite === "SQLITE_BUSY") return make(503, "BUSY", "The database is busy. Please try again.");

  return make(
    500,
    "INTERNAL_ERROR",
    "Something went wrong. The details were logged.",
    undefined,
    true,
  );
}

export interface ErrorLogger {
  error(message: string, meta?: Record<string, unknown>): void;
}

export function errorHandler(logger: ErrorLogger) {
  return (error: Error, c: Context) => {
    const { status, body, unexpected } = classifyError(error);
    if (unexpected) {
      logger.error("Unhandled API error", {
        method: c.req.method,
        path: c.req.path,
        error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      });
    }
    return c.json(body, status);
  };
}
