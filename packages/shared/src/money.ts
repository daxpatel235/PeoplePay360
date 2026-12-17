/**
 * Money helpers: every amount is a whole number of **paise** (1 rupee = 100), never a float.
 * Parsing, half-up rounding, Indian digit grouping (12,34,567.89), proration and percent-of.
 *
 * - Parse from strings and multiply/divide through BigInt.
 * - Rounding is half-up in the Python `ROUND_HALF_UP` sense (ties go away from zero),
 *   so results match the old Python engine to the paisa.
 * - Round only once, at line level: chain exact maths, then call a rounding helper.
 */

import { DecimalError, formatScaled, parseScaled, toSafeNumber } from "./decimal.js";

declare const paiseBrand: unique symbol;
declare const milliPercentBrand: unique symbol;

/** A whole number of paise. Always a safe integer. */
export type Paise = number & { readonly [paiseBrand]: true };

/** A percentage in thousandths of a percent: 12.5% = 12_500. Matches the old `percentage(7,3)`. */
export type MilliPercent = number & { readonly [milliPercentBrand]: true };

export class MoneyError extends DecimalError {
  override name = "MoneyError";
}

export const ZERO_PAISE = 0 as Paise;

const PAISE_PER_RUPEE = 100n;
const MILLI_PERCENT_PER_WHOLE = 100_000n; // 100% × 1000

/** Checks that a number is a whole, safe number of paise. */
export function paise(value: number): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`Not a whole number of paise: ${value}`);
  }
  return value as Paise;
}

/** Checks that a number is a whole number of thousandths of a percent. */
export function milliPercent(value: number): MilliPercent {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`Not a whole number of thousandths of a percent: ${value}`);
  }
  return value as MilliPercent;
}

function fromBigInt(value: bigint): Paise {
  return toSafeNumber(value, "Amount", MoneyError) as Paise;
}

/**
 * Divides and rounds half-up (ties away from zero, like Python's ROUND_HALF_UP).
 * Throws on division by zero.
 */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new MoneyError("Division by zero");
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  let q = n / d;
  if ((n % d) * 2n >= d) q += 1n;
  return negative ? -q : q;
}

/**
 * Parses a rupee amount such as `"1234.5"` or `"-0.05"` into paise.
 * Plain digits only (no commas or symbols); at most 2 decimal places.
 */
export function parseRupees(text: string): Paise {
  return fromBigInt(parseScaled(text, 2, "rupee amount", MoneyError));
}

/** Formats paise as a plain rupee string with 2 decimals, e.g. `123456` → `"1234.56"`. For APIs and CSV. */
export function toRupeeString(amount: Paise): string {
  return formatScaled(BigInt(amount), 2);
}

/** Groups digits the Indian way: 1234567 → "12,34,567". */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+$)/g, ",")},${lastThree}`;
}

/** Formats paise for display with Indian grouping, e.g. `12345678` → `"₹1,23,456.78"`. */
export function formatINR(amount: Paise, options: { symbol?: boolean } = {}): string {
  const { symbol = true } = options;
  const plain = toRupeeString(amount);
  const negative = plain.startsWith("-");
  const [whole = "0", fraction = "00"] = (negative ? plain.slice(1) : plain).split(".");
  return `${negative ? "-" : ""}${symbol ? "₹" : ""}${groupIndian(whole)}.${fraction}`;
}

/** Adds amounts; throws if the result leaves the safe integer range. */
export function addPaise(...amounts: Paise[]): Paise {
  return fromBigInt(amounts.reduce((total, a) => total + BigInt(a), 0n));
}

/** Subtracts `b` from `a`; throws if the result leaves the safe integer range. */
export function subtractPaise(a: Paise, b: Paise): Paise {
  return fromBigInt(BigInt(a) - BigInt(b));
}

/**
 * `amount × numerator ÷ denominator`, rounded half-up once at the end.
 * Use for proration, e.g. `prorate(wage, workedDays, workingDays)`.
 * The ratio must be given as whole numbers (scale it first, e.g. half days as ×2).
 */
export function prorate(
  amount: Paise,
  numerator: number | bigint,
  denominator: number | bigint,
): Paise {
  return fromBigInt(divRoundHalfUp(BigInt(amount) * BigInt(numerator), BigInt(denominator)));
}

/** `rate` percent of `amount`, rounded half-up. 12% of ₹30,000.00 → ₹3,600.00. */
export function percentOf(amount: Paise, rate: MilliPercent): Paise {
  return fromBigInt(divRoundHalfUp(BigInt(amount) * BigInt(rate), MILLI_PERCENT_PER_WHOLE));
}

/** Parses a percentage such as `"12.5"` into thousandths of a percent (12_500). At most 3 decimals. */
export function parsePercent(text: string): MilliPercent {
  const value = parseScaled(text, 3, "percentage", MoneyError);
  return toSafeNumber(value, "Percentage", MoneyError) as MilliPercent;
}

/** Formats thousandths of a percent with 3 decimals, like the old `percentage(7,3)`: 12_500 → `"12.500"`. */
export function toPercentString(rate: MilliPercent): string {
  return formatScaled(BigInt(rate), 3);
}

/** Whole rupees → paise (e.g. for seed data). */
export function rupeesToPaise(wholeRupees: number): Paise {
  if (!Number.isSafeInteger(wholeRupees)) {
    throw new MoneyError(`Not a whole number of rupees: ${wholeRupees}`);
  }
  return fromBigInt(BigInt(wholeRupees) * PAISE_PER_RUPEE);
}
