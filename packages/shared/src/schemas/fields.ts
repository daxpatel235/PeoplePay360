/**
 * Field building blocks for every form and API body.
 * Decimal text in, exact integers out (paise, milli-percent, hundredths); dates, times, PAN, IFSC.
 *
 * Wire rules (ADR 0008):
 * - Money, percentages and hours/days travel as **decimal text** ("30000.00", "12.5", "7.50") and
 *   come out of the schema as exact integers (paise, thousandths of a percent, hundredths).
 *   JSON numbers are refused for these, because a float like 0.1 + 0.2 must never reach payroll.
 * - Text is trimmed. An empty optional field ("" from a cleared input) becomes `null`.
 *   In an update, `null` clears a field and a missing key leaves it unchanged.
 * - Dates are real calendar dates `YYYY-MM-DD`; times are 24-hour `HH:MM[:SS]`, stored as `HH:MM:SS`.
 */
import { z } from "zod";
import { DecimalError } from "../decimal.js";
import { parsePercent, parseRupees, type MilliPercent, type Paise } from "../money.js";
import { isReservedVariable, RULE_CODE_PATTERN, VARIABLE_NAME_PATTERN } from "../payroll-names.js";
import { parseHundredths, type Hundredths } from "../quantity.js";

/** Column limits of the old app: amounts `Numeric(14,2)`, percentages `Numeric(7,3)`, days `Numeric(8,2)`. */
export const MAX_AMOUNT_PAISE = 99_999_999_999_999; // ₹999,999,999,999.99
export const MAX_PERCENT_MILLI = 9_999_999; // 9999.999 %
export const MAX_HUNDREDTHS = 99_999_999; // 999999.99

// ---------------------------------------------------------------------------
// Identifiers, dates and times
// ---------------------------------------------------------------------------

export const id = () => z.uuid({ error: "Must be a valid ID." });

/** An optional reference: a missing key leaves it alone, `null` clears it. */
export const optionalId = () => id().nullable().optional();

export const isoDate = () => z.iso.date({ error: "Enter a real date as YYYY-MM-DD." });

export const optionalDate = () => isoDate().nullable().optional();

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

/** 24-hour time; `"09:00"` is stored as `"09:00:00"`. */
export const timeOfDay = () =>
  z
    .string()
    .trim()
    .regex(TIME_PATTERN, { error: "Enter a time as HH:MM (24-hour)." })
    .transform((time) => (time.length === 5 ? `${time}:00` : time));

/** Minutes since midnight of a validated `HH:MM:SS`. */
export function minutesOfDay(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** True if `end` is on or after `start` (or either is missing). ISO dates compare as text. */
export function datesInOrder(start: string | null | undefined, end: string | null | undefined) {
  return !start || !end || end >= start;
}

/** Whole days from `start` to `end` (both `YYYY-MM-DD`). */
export function daysBetween(start: string, end: string): number {
  return Math.round(
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000,
  );
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** Required text: trimmed, not empty. */
export const requiredText = (max: number) =>
  z
    .string({ error: "Required." })
    .trim()
    .min(1, { error: "Required." })
    .max(max, { error: `At most ${max} characters.` });

/** Optional text: trimmed; `""` becomes `null`. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `At most ${max} characters.` })
    .transform((text) => (text === "" ? null : text))
    .nullable()
    .optional();

/** Email, trimmed and lower-cased (the database refuses mixed case). */
export const email = () =>
  z
    .string({ error: "Required." })
    .trim()
    .toLowerCase()
    .max(254, { error: "At most 254 characters." })
    .pipe(z.email({ error: "Enter a valid email address." }));

/** Optional text normalised to upper case without spaces, checked against `pattern`. */
function optionalUpperCode(pattern: RegExp, message: string) {
  return z
    .string()
    .transform((text) => text.replace(/\s+/g, "").toUpperCase())
    .refine((text) => text === "" || pattern.test(text), { error: message })
    .transform((text) => (text === "" ? null : text))
    .nullable()
    .optional();
}

/** PAN: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F). */
export const pan = () =>
  optionalUpperCode(/^[A-Z]{5}\d{4}[A-Z]$/, "Enter a valid PAN, e.g. ABCDE1234F.");

/** IFSC: 4 letters, a zero, then 6 letters or digits (e.g. HDFC0001245). */
export const ifsc = () =>
  optionalUpperCode(/^[A-Z]{4}0[A-Z\d]{6}$/, "Enter a valid IFSC, e.g. HDFC0001245.");

/** Bank account number: 6–20 letters or digits; spaces are ignored. */
export const bankAccountNumber = () =>
  optionalUpperCode(/^[A-Z\d]{6,20}$/, "Enter the account number (6–20 digits).");

/** A salary rule code, e.g. `BASIC`, `HRA`, `PF_EMPLOYEE`. Upper-cased; may not shadow a built-in. */
export const ruleCode = () =>
  z
    .string({ error: "Required." })
    .trim()
    .toUpperCase()
    .min(1, { error: "Required." })
    .max(50, { error: "At most 50 characters." })
    .regex(RULE_CODE_PATTERN, {
      error:
        "Start with a letter and use only letters, digits and _ (formulas refer to it by name).",
    })
    .refine((code) => !isReservedVariable(code.toLowerCase()), {
      error: (issue) =>
        `"${String(issue.input).toLowerCase()}" is already a payroll variable; choose another code.`,
    });

/** A formula variable name such as `basic` or `monthly_wage`. Lower-cased. */
export const variableName = () =>
  z
    .string()
    .trim()
    .toLowerCase()
    .max(50, { error: "At most 50 characters." })
    .regex(VARIABLE_NAME_PATTERN, { error: "Enter a variable name such as basic or gross." });

/** An IANA time zone such as `Asia/Kolkata`. */
export const timeZone = () =>
  z
    .string()
    .trim()
    .refine(
      (zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return zone !== "";
        } catch {
          return false;
        }
      },
      { error: "Enter a valid time zone, e.g. Asia/Kolkata." },
    );

// ---------------------------------------------------------------------------
// Exact numbers (money, percentages, hours/days)
// ---------------------------------------------------------------------------

/** Accepts `1,23,456.78` (Indian) or `123,456.78` (international) grouping and a leading ₹. */
function stripGrouping(text: string): string {
  const plain = text.trim().replace(/^₹\s*/, "");
  const [whole = "", ...rest] = plain.split(".");
  if (!whole.includes(",")) return plain;
  const indian = /^[+-]?\d{1,2}(?:,\d{2})*,\d{3}$/;
  const international = /^[+-]?\d{1,3}(?:,\d{3})+$/;
  if (!indian.test(whole) && !international.test(whole)) return plain; // rejected by the parser
  return [whole.replaceAll(",", ""), ...rest].join(".");
}

interface ExactOptions {
  /** Default false: money, rates and quantities in forms are never negative. */
  allowNegative?: boolean;
}

function exactDecimal<T extends number>(
  parse: (text: string) => T,
  max: number,
  formatMessage: string,
  options: ExactOptions,
) {
  return z.string({ error: formatMessage }).transform((text, ctx): T => {
    let value: T;
    try {
      value = parse(stripGrouping(text));
    } catch (error) {
      if (!(error instanceof DecimalError)) throw error;
      ctx.issues.push({ code: "custom", message: formatMessage, input: text });
      return z.NEVER;
    }
    if (value < 0 && !options.allowNegative) {
      ctx.issues.push({ code: "custom", message: "Must not be negative.", input: text });
      return z.NEVER;
    }
    if (Math.abs(value) > max) {
      ctx.issues.push({ code: "custom", message: "This number is too large.", input: text });
      return z.NEVER;
    }
    return value;
  });
}

/** Rupees as text → paise. `"30,000.50"` → 3_000_050. */
export const rupees = (options: ExactOptions = {}) =>
  exactDecimal<Paise>(
    parseRupees,
    MAX_AMOUNT_PAISE,
    "Enter an amount in rupees with at most 2 decimals, e.g. 1234.50.",
    options,
  );

/** A percentage as text → thousandths of a percent. `"12.5"` → 12_500. */
export const percent = (options: ExactOptions = {}) =>
  exactDecimal<MilliPercent>(
    parsePercent,
    MAX_PERCENT_MILLI,
    "Enter a percentage with at most 3 decimals, e.g. 12.5.",
    options,
  );

/** Hours or days as text → hundredths. `"7.5"` → 750. */
export const quantity = (options: ExactOptions = {}) =>
  exactDecimal<Hundredths>(
    parseHundredths,
    MAX_HUNDREDTHS,
    "Enter a number with at most 2 decimals, e.g. 1.5.",
    options,
  );

// ---------------------------------------------------------------------------
// Query strings
// ---------------------------------------------------------------------------

/** A whole number from a query string (`?page=2`). */
export const queryInt = () => z.coerce.number({ error: "Must be a whole number." }).int();

/** `true/false`, `1/0`, `yes/no` from a query string. */
export const queryBool = () => z.stringbool({ error: "Must be true or false." });
