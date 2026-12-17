/**
 * Tests for the field builders.
 * Exact money/percent/quantity text, real dates and times, PAN and IFSC formats, email normalising.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  daysBetween,
  datesInOrder,
  email,
  ifsc,
  isoDate,
  optionalText,
  pan,
  percent,
  quantity,
  ruleCode,
  rupees,
  timeOfDay,
  timeZone,
  variableName,
} from "./fields.js";

function messages(schema: z.ZodType, input: unknown): string[] {
  const result = schema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("rupees", () => {
  const schema = rupees();

  it.each([
    ["30000", 3_000_000],
    ["30000.5", 3_000_050],
    ["0.05", 5],
    [" 1234.56 ", 123_456],
    ["30,000.50", 3_000_050],
    ["1,23,456.78", 12_345_678],
    ["123,456.78", 12_345_678],
    ["₹1,234", 123_400],
    ["999999999999.99", 99_999_999_999_999],
  ])("parses %j to %d paise", (text, paise) => {
    expect(schema.parse(text)).toBe(paise);
  });

  it.each(["12.345", "abc", "", "1,2.5", "12,34", "1e5", "0x10"])("refuses %j", (text) => {
    expect(messages(schema, text)).toEqual([
      "Enter an amount in rupees with at most 2 decimals, e.g. 1234.50.",
    ]);
  });

  it("refuses JSON numbers, so a float can never reach payroll", () => {
    expect(schema.safeParse(30000).success).toBe(false);
    expect(schema.safeParse(0.1 + 0.2).success).toBe(false);
  });

  it("refuses negatives unless allowed", () => {
    expect(messages(schema, "-5")).toEqual(["Must not be negative."]);
    expect(rupees({ allowNegative: true }).parse("-5")).toBe(-500);
  });

  it("refuses amounts beyond the old Numeric(14,2) column", () => {
    expect(messages(schema, "1000000000000")).toEqual(["This number is too large."]);
    expect(messages(schema, "99999999999999999999")).toEqual([
      "Enter an amount in rupees with at most 2 decimals, e.g. 1234.50.",
    ]);
  });
});

describe("percent and quantity", () => {
  it("parses percentages to thousandths", () => {
    expect(percent().parse("12")).toBe(12_000);
    expect(percent().parse("12.5")).toBe(12_500);
    expect(percent().parse("9999.999")).toBe(9_999_999);
  });

  it("refuses too many decimals, too large and negative percentages", () => {
    expect(percent().safeParse("1.2345").success).toBe(false);
    expect(percent().safeParse("10000").success).toBe(false);
    expect(percent().safeParse("-1").success).toBe(false);
  });

  it("parses hours/days to hundredths", () => {
    expect(quantity().parse("7.5")).toBe(750);
    expect(quantity().parse("12")).toBe(1200);
    expect(quantity().safeParse("0.125").success).toBe(false);
    expect(quantity().safeParse("1000000").success).toBe(false);
  });
});

describe("dates and times", () => {
  it.each([
    ["2024-02-29", true],
    ["2026-02-28", true],
    ["2026-02-29", false],
    ["2026-04-31", false],
    ["2026-13-01", false],
    ["2026-1-01", false],
    ["01/02/2026", false],
  ])("isoDate %s → %s", (text, ok) => {
    expect(isoDate().safeParse(text).success).toBe(ok);
  });

  it("normalises times to HH:MM:SS", () => {
    expect(timeOfDay().parse("09:00")).toBe("09:00:00");
    expect(timeOfDay().parse("23:59:59")).toBe("23:59:59");
  });

  it.each(["9:00", "24:00", "12:60", "12:00:60", "noon"])("refuses time %j", (text) => {
    expect(timeOfDay().safeParse(text).success).toBe(false);
  });

  it("compares and counts ISO dates", () => {
    expect(datesInOrder("2026-01-01", "2026-01-01")).toBe(true);
    expect(datesInOrder("2026-01-02", "2026-01-01")).toBe(false);
    expect(datesInOrder("2026-01-02", null)).toBe(true);
    expect(daysBetween("2026-01-01", "2026-12-31")).toBe(364);
    expect(daysBetween("2024-02-28", "2024-03-01")).toBe(2);
  });

  it("accepts real time zones only", () => {
    expect(timeZone().safeParse("Asia/Kolkata").success).toBe(true);
    expect(timeZone().safeParse("Mars/Olympus").success).toBe(false);
    expect(timeZone().safeParse("").success).toBe(false);
  });
});

describe("text", () => {
  const schema = optionalText(5);

  it("trims, turns empty into null and keeps null/undefined", () => {
    expect(schema.parse(" abc ")).toBe("abc");
    expect(schema.parse("   ")).toBeNull();
    expect(schema.parse(null)).toBeNull();
    expect(schema.parse(undefined)).toBeUndefined();
  });

  it("counts length after trimming", () => {
    expect(schema.parse("  abcde  ")).toBe("abcde");
    expect(messages(schema, "abcdef")).toEqual(["At most 5 characters."]);
  });

  it("lower-cases and validates emails", () => {
    expect(email().parse("  Asha.Rao@Example.COM ")).toBe("asha.rao@example.com");
    expect(messages(email(), "not-an-email")).toEqual(["Enter a valid email address."]);
  });

  it("normalises PAN and IFSC", () => {
    expect(pan().parse("abcde 1234 f")).toBe("ABCDE1234F");
    expect(pan().parse("")).toBeNull();
    expect(pan().safeParse("ABCD1234F").success).toBe(false);
    expect(ifsc().parse("hdfc0001245")).toBe("HDFC0001245");
    expect(ifsc().safeParse("HDFC1001245").success).toBe(false); // 5th character must be 0
  });
});

describe("payroll names", () => {
  it("upper-cases rule codes", () => {
    expect(ruleCode().parse(" hra ")).toBe("HRA");
    expect(ruleCode().parse("pf_employee")).toBe("PF_EMPLOYEE");
  });

  it("allows the canonical codes BASIC, GROSS and NET", () => {
    for (const code of ["BASIC", "GROSS", "NET"]) expect(ruleCode().parse(code)).toBe(code);
  });

  it("refuses codes that shadow a built-in variable", () => {
    expect(messages(ruleCode(), "MONTHLY_WAGE")).toEqual([
      '"monthly_wage" is already a payroll variable; choose another code.',
    ]);
  });

  it("refuses codes that aren't identifiers", () => {
    expect(ruleCode().safeParse("1X").success).toBe(false);
    expect(ruleCode().safeParse("HOUSE RENT").success).toBe(false);
    expect(ruleCode().safeParse("").success).toBe(false);
  });

  it("lower-cases variable names", () => {
    expect(variableName().parse("Basic")).toBe("basic");
    expect(variableName().safeParse("basic+1").success).toBe(false);
  });
});
