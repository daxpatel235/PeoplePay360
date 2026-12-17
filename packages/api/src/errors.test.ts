/**
 * Tests for error classification.
 * API, zod, payroll and SQLite errors get the right status and envelope; unknown errors never leak.
 */
import {
  InvalidSalaryRuleError,
  NoApplicableContractError,
  FormulaError,
} from "@peoplepay360/payroll";
import { MoneyError, loginSchema } from "@peoplepay360/shared";
import { describe, expect, it } from "vitest";
import { ApiError, classifyError, conflict } from "./errors.js";

describe("error classification", () => {
  it("passes API errors through", () => {
    expect(classifyError(conflict("Code already used.", "DUPLICATE_CODE"))).toMatchObject({
      status: 409,
      body: { error: { code: "DUPLICATE_CODE", message: "Code already used." } },
    });
    expect(classifyError(new ApiError(404, "NOT_FOUND", "Employee not found.")).status).toBe(404);
  });

  it("turns zod errors into field-level validation errors", () => {
    const result = loginSchema.safeParse({ email: "x", password: "" });
    const classified = classifyError(result.error);
    expect(classified.status).toBe(422);
    expect(classified.body.error.code).toBe("VALIDATION_ERROR");
    expect(classified.body.error.details).toMatchObject({
      fields: expect.arrayContaining([
        expect.objectContaining({ path: "email" }),
        expect.objectContaining({ path: "password" }),
      ]),
    });
  });

  it("maps payroll engine errors to the old statuses", () => {
    expect(classifyError(new FormulaError("bad")).status).toBe(422);
    expect(classifyError(new InvalidSalaryRuleError("bad")).status).toBe(422);
    expect(classifyError(new NoApplicableContractError("none")).status).toBe(409);
    expect(classifyError(new MoneyError("too big")).body.error.code).toBe("VALIDATION_ERROR");
  });

  it("maps database constraint failures without leaking SQL", () => {
    const unique = Object.assign(new Error("UNIQUE constraint failed: employees.email"), {
      code: "SQLITE_CONSTRAINT_UNIQUE",
    });
    expect(classifyError(unique)).toMatchObject({
      status: 409,
      body: { error: { code: "CONFLICT", message: "That value is already in use." } },
    });
    const busy = Object.assign(new Error("database is locked"), { code: "SQLITE_BUSY" });
    expect(classifyError(busy).status).toBe(503);
  });

  it("hides unexpected errors and flags them for the log", () => {
    const classified = classifyError(
      new TypeError("cannot read secret of undefined at /home/x.ts:12"),
    );
    expect(classified).toMatchObject({
      status: 500,
      unexpected: true,
      body: { error: { code: "INTERNAL_ERROR" } },
    });
    expect(JSON.stringify(classified.body)).not.toContain("secret");
  });
});
