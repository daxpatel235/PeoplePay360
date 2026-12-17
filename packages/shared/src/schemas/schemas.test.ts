/**
 * Tests for every form and API schema.
 * Strict bodies, no `organizationId`, no defaults on update, exact conversions and each domain's
 * rules.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import * as schemas from "./index.js";
import {
  allocationCreateSchema,
  allocationUpdateSchema,
  attendanceCorrectionSchema,
  candidateCreateSchema,
  contractCreateSchema,
  contractUpdateSchema,
  documentCreateSchema,
  employeeCreateSchema,
  employeeStatusSchema,
  employeeUpdateSchema,
  listQuerySchema,
  loginSchema,
  myTimeOffRequestSchema,
  ownProfileUpdateSchema,
  payrunCreateSchema,
  salaryRuleCreateSchema,
  salaryRuleProblems,
  salaryRuleUpdateSchema,
  salaryStructureCreateSchema,
  scheduleDaySchema,
  simulateSchema,
  timeOffRefuseSchema,
  timeOffRequestCreateSchema,
  workingScheduleCreateSchema,
} from "./index.js";

const ID = "3f2b8c1e-6a4d-4e7b-9c2a-1d5e8f0a7b6c";
const OTHER_ID = "9a1c4e7b-2d5f-4a8c-b3e6-0f1d2c3b4a59";

/** Paths of the issues, e.g. ["terminationDate"]. */
function issuePaths(schema: z.ZodType, input: unknown): string[] {
  const result = schema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
}

function issueCodes(schema: z.ZodType, input: unknown): string[] {
  const result = schema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.code);
}

/** Every exported `…Schema` except the (deliberately non-strict) list query. */
const bodySchemas: [string, z.ZodType][] = [];
for (const [name, value] of Object.entries(schemas)) {
  if (name.endsWith("Schema") && name !== "listQuerySchema" && value instanceof z.ZodType) {
    bodySchemas.push([name, value]);
  }
}
const updateSchemas = bodySchemas.filter(([name]) => name.endsWith("UpdateSchema"));

describe("every body schema", () => {
  it("is found by this test (guards the filter above)", () => {
    expect(bodySchemas.length).toBeGreaterThanOrEqual(30);
    expect(updateSchemas.length).toBeGreaterThanOrEqual(9);
  });

  it.each(bodySchemas)("%s refuses organizationId and other unknown keys", (_name, schema) => {
    // The caller's organization always comes from the session, never from the body.
    expect(issueCodes(schema, { organizationId: ID })).toContain("unrecognized_keys");
  });

  it.each(updateSchemas)("%s leaves a field alone when its key is missing", (_name, schema) => {
    // zod keeps .default() inside .partial(); an update must never reset fields to defaults.
    expect(schema.parse({})).toEqual({});
  });
});

describe("employees", () => {
  const minimal = {
    firstName: " Asha ",
    lastName: "Rao",
    email: "Asha.Rao@Example.com",
    hireDate: "2026-04-01",
    department: "Engineering",
    jobPosition: "Developer",
  };

  it("applies defaults and normalises", () => {
    expect(employeeCreateSchema.parse(minimal)).toEqual({
      ...minimal,
      firstName: "Asha",
      email: "asha.rao@example.com",
      employeeType: "FULL_TIME",
      status: "ACTIVE",
    });
  });

  it("refuses a termination date before the hire date", () => {
    expect(
      issuePaths(employeeCreateSchema, {
        ...minimal,
        status: "TERMINATED",
        terminationDate: "2026-03-31",
      }),
    ).toEqual(["terminationDate"]);
    expect(
      issuePaths(employeeUpdateSchema, { hireDate: "2026-04-01", terminationDate: "2026-03-31" }),
    ).toEqual(["terminationDate"]);
  });

  it("refuses fields the server owns", () => {
    for (const key of ["userId", "avatarUrl", "isArchived", "id"]) {
      expect(issueCodes(employeeCreateSchema, { ...minimal, [key]: "x" })).toContain(
        "unrecognized_keys",
      );
    }
  });

  it("clears optional fields with null but never required ones", () => {
    expect(employeeUpdateSchema.parse({ phone: null, managerId: null })).toEqual({
      phone: null,
      managerId: null,
    });
    expect(issuePaths(employeeUpdateSchema, { firstName: null })).toEqual(["firstName"]);
    expect(issuePaths(employeeUpdateSchema, { firstName: "  " })).toEqual(["firstName"]);
  });

  it("keeps employment, bank and tax fields out of self-service edits", () => {
    expect(ownProfileUpdateSchema.parse({ phone: "98450 12345", city: "Pune" })).toEqual({
      phone: "98450 12345",
      city: "Pune",
    });
    for (const key of ["department", "status", "bankAccountNumber", "taxIdentifier", "hireDate"]) {
      expect(ownProfileUpdateSchema.safeParse({ [key]: "x" }).success).toBe(false);
    }
  });

  it("pairs the Terminated status with a termination date, and keeps status out of edits", () => {
    expect(issuePaths(employeeCreateSchema, { ...minimal, status: "TERMINATED" })).toEqual([
      "terminationDate",
    ]);
    expect(issuePaths(employeeCreateSchema, { ...minimal, terminationDate: "2026-05-01" })).toEqual(
      ["terminationDate"],
    );
    expect(
      employeeCreateSchema.safeParse({
        ...minimal,
        status: "TERMINATED",
        terminationDate: "2026-05-01",
      }).success,
    ).toBe(true);
    expect(issueCodes(employeeUpdateSchema, { status: "ACTIVE" })).toContain("unrecognized_keys");
  });

  it("refuses TERMINATED as a plain status change", () => {
    expect(employeeStatusSchema.parse({ status: "ON_LEAVE" })).toEqual({ status: "ON_LEAVE" });
    expect(employeeStatusSchema.safeParse({ status: "TERMINATED" }).success).toBe(false);
  });
});

describe("contracts", () => {
  const minimal = { employeeId: ID, startDate: "2026-04-01", wage: "45,000.00" };

  it("turns the wage into paise and applies defaults", () => {
    expect(contractCreateSchema.parse(minimal)).toEqual({
      ...minimal,
      wage: 4_500_000,
      wageType: "MONTHLY",
      employmentType: "FULL_TIME",
      status: "DRAFT",
    });
  });

  it("refuses an end date before the start date", () => {
    expect(issuePaths(contractCreateSchema, { ...minimal, endDate: "2026-03-01" })).toEqual([
      "endDate",
    ]);
  });

  it("can't move a contract to another employee", () => {
    expect(issueCodes(contractUpdateSchema, { employeeId: OTHER_ID })).toContain(
      "unrecognized_keys",
    );
  });
});

describe("working schedules", () => {
  const monday = { weekday: 0, startTime: "09:00", endTime: "18:00", breakMinutes: 60 };

  it("normalises a working day", () => {
    expect(scheduleDaySchema.parse(monday)).toEqual({
      ...monday,
      isWorkingDay: true,
      startTime: "09:00:00",
      endTime: "18:00:00",
    });
  });

  it.each([
    [{ weekday: 0 }, ["startTime"]],
    [{ weekday: 0, startTime: "09:00" }, ["endTime"]],
    [{ ...monday, endTime: "09:00" }, ["endTime"]],
    [{ ...monday, breakMinutes: 600 }, ["breakMinutes"]],
    [{ ...monday, weekday: 7 }, ["weekday"]],
  ])("refuses an invalid day %j", (day, paths) => {
    expect(issuePaths(scheduleDaySchema, day)).toEqual(paths);
  });

  it("allows a day off without times", () => {
    expect(scheduleDaySchema.safeParse({ weekday: 6, isWorkingDay: false }).success).toBe(true);
  });

  it("refuses the same weekday twice and applies defaults", () => {
    const base = { name: "General", code: "GEN", days: [monday] };
    expect(workingScheduleCreateSchema.parse(base)).toMatchObject({
      scheduleType: "FIXED",
      timezone: "Asia/Kolkata",
      active: true,
    });
    expect(issuePaths(workingScheduleCreateSchema, { ...base, days: [monday, monday] })).toEqual([
      "days",
    ]);
  });
});

describe("attendance and time off", () => {
  it("requires a reason for every attendance correction", () => {
    expect(issuePaths(attendanceCorrectionSchema, { checkOut: "18:00" })).toEqual([
      "correctionReason",
    ]);
    expect(
      attendanceCorrectionSchema.parse({
        checkOut: "18:00",
        correctionReason: "Forgot to check out",
      }),
    ).toEqual({
      checkOut: "18:00:00",
      correctionReason: "Forgot to check out",
    });
  });

  it("stores allocations in hundredths and never edits taken amount or status", () => {
    expect(
      allocationCreateSchema.parse({
        employeeId: ID,
        timeOffTypeId: OTHER_ID,
        allocatedAmount: "12.5",
        validityStart: "2026-01-01",
      }).allocatedAmount,
    ).toBe(1250);
    expect(allocationUpdateSchema.safeParse({ takenAmount: "1" }).success).toBe(false);
    expect(allocationUpdateSchema.safeParse({ status: "CANCELLED" }).success).toBe(false);
  });

  it("checks request dates and span", () => {
    const request = { timeOffTypeId: ID, startDate: "2026-05-04", endDate: "2026-05-08" };
    expect(myTimeOffRequestSchema.parse(request)).toEqual(request);
    expect(issuePaths(myTimeOffRequestSchema, { ...request, endDate: "2026-05-01" })).toEqual([
      "endDate",
    ]);
    expect(issuePaths(myTimeOffRequestSchema, { ...request, endDate: "2027-05-08" })).toEqual([
      "endDate",
    ]);
    expect(myTimeOffRequestSchema.safeParse({ ...request, employeeId: OTHER_ID }).success).toBe(
      false,
    );
    expect(timeOffRequestCreateSchema.safeParse({ ...request, employeeId: OTHER_ID }).success).toBe(
      true,
    );
  });

  it("requires a reason when refusing", () => {
    expect(issuePaths(timeOffRefuseSchema, {})).toEqual(["reason"]);
    expect(issuePaths(timeOffRefuseSchema, { reason: " " })).toEqual(["reason"]);
  });
});

describe("salary rules and structures", () => {
  const base = { name: "Basic", code: "basic", category: "BASIC", sequence: 1 };

  it("requires what each computation type needs", () => {
    expect(issuePaths(salaryRuleCreateSchema, { ...base, computationType: "FIXED" })).toEqual([
      "amount",
    ]);
    expect(issuePaths(salaryRuleCreateSchema, { ...base, computationType: "PERCENTAGE" })).toEqual([
      "percentage",
      "percentageBase",
    ]);
    expect(
      issuePaths(salaryRuleCreateSchema, { ...base, computationType: "FORMULA", formula: " " }),
    ).toEqual(["formula"]);
  });

  it("parses a percentage rule exactly", () => {
    const rule = salaryRuleCreateSchema.parse({
      ...base,
      name: "Provident fund",
      code: "pf",
      category: "DEDUCTION",
      computationType: "PERCENTAGE",
      percentage: "12",
      percentageBase: "Basic",
    });
    expect(rule).toMatchObject({
      code: "PF",
      percentage: 12_000,
      percentageBase: "basic",
      active: true,
    });
  });

  it("limits formula length", () => {
    const formula = "1+".repeat(250) + "1"; // 501 characters
    expect(
      issuePaths(salaryRuleCreateSchema, { ...base, computationType: "FORMULA", formula }),
    ).toEqual(["formula"]);
  });

  it("doesn't allow the code to change", () => {
    expect(salaryRuleUpdateSchema.safeParse({ code: "NEW" }).success).toBe(false);
  });

  it("re-checks a merged rule after an update", () => {
    expect(salaryRuleProblems({ computationType: "FIXED", amount: 0 })).toEqual([]);
    expect(salaryRuleProblems({ computationType: "FIXED", amount: null })).toHaveLength(1);
  });

  it("refuses duplicate rule codes and other currencies", () => {
    const rule = { ...base, computationType: "FIXED", amount: "1000" };
    expect(
      issuePaths(salaryStructureCreateSchema, { name: "S", code: "S", rules: [rule, rule] }),
    ).toEqual(["rules"]);
    expect(salaryStructureCreateSchema.parse({ name: "S", code: "S" })).toMatchObject({
      currency: "INR",
      rules: [],
    });
    expect(
      issuePaths(salaryStructureCreateSchema, { name: "S", code: "S", currency: "USD" }),
    ).toEqual(["currency"]);
  });
});

describe("payruns and simulation", () => {
  const run = {
    name: "April",
    salaryStructureId: ID,
    periodStart: "2026-04-01",
    periodEnd: "2026-04-30",
  };

  it("checks the period and the employee list", () => {
    expect(payrunCreateSchema.parse(run)).toEqual(run);
    expect(issuePaths(payrunCreateSchema, { ...run, periodEnd: "2026-03-31" })).toEqual([
      "periodEnd",
    ]);
    expect(issuePaths(payrunCreateSchema, { ...run, employeeIds: [ID, ID] })).toEqual([
      "employeeIds",
    ]);
    expect(issuePaths(payrunCreateSchema, { ...run, employeeIds: [] })).toEqual(["employeeIds"]);
  });

  it("parses override amounts keyed by rule code", () => {
    const result = simulateSchema.parse({
      employeeId: ID,
      periodStart: "2026-04-01",
      periodEnd: "2026-04-30",
      overrideWage: "50000",
      overrideRuleAmounts: { HRA: "12000.50" },
    });
    expect(result.overrideWage).toBe(5_000_000);
    expect(result.overrideRuleAmounts).toEqual({ HRA: 1_200_050 });
  });
});

describe("workspace", () => {
  it("never takes a file path from the client", () => {
    const document = { employeeId: ID, documentType: "ID_PROOF", documentName: "Aadhaar" };
    expect(documentCreateSchema.safeParse(document).success).toBe(true);
    expect(
      issueCodes(documentCreateSchema, { ...document, fileUrl: "uploads/other/secret.pdf" }),
    ).toContain("unrecognized_keys");
  });

  it("checks ratings and resume links", () => {
    const candidate = { fullName: "Ravi Kumar", email: "ravi@example.com" };
    expect(candidateCreateSchema.parse(candidate)).toMatchObject({ status: "APPLIED" });
    expect(issuePaths(candidateCreateSchema, { ...candidate, rating: 6 })).toEqual(["rating"]);
    expect(
      issuePaths(candidateCreateSchema, { ...candidate, resumeUrl: "javascript:alert(1)" }),
    ).toEqual(["resumeUrl"]);
  });
});

describe("auth and lists", () => {
  it("never trims a password", () => {
    expect(loginSchema.parse({ email: "A@B.co", password: " secret " })).toEqual({
      email: "a@b.co",
      password: " secret ",
    });
  });

  it("parses list query strings with defaults", () => {
    expect(listQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 25,
      sortOrder: "asc",
      includeArchived: false,
    });
    expect(
      listQuerySchema.parse({ page: "3", includeArchived: "true", status: "ACTIVE" }),
    ).toMatchObject({
      page: 3,
      includeArchived: true,
    });
    expect(issuePaths(listQuerySchema, { pageSize: "500" })).toEqual(["pageSize"]);
    expect(issuePaths(listQuerySchema, { sortBy: "name; DROP TABLE" })).toEqual(["sortBy"]);
  });
});
