/**
 * Hours and days stored as hundredths (the database's `*_x100` columns): 7.5 hours = 750.
 * Same exact text <-> integer rules as money, so no float ever touches a stored quantity.
 */
import { DecimalError, formatScaled, parseScaled, toSafeNumber } from "./decimal.js";

declare const hundredthsBrand: unique symbol;

/** Hours or days × 100. Always a safe integer. */
export type Hundredths = number & { readonly [hundredthsBrand]: true };

/** Checks that a number is a whole number of hundredths. */
export function hundredths(value: number): Hundredths {
  if (!Number.isSafeInteger(value)) {
    throw new DecimalError(`Not a whole number of hundredths: ${value}`);
  }
  return value as Hundredths;
}

/** Parses `"12.5"` into 1250. At most 2 decimal places. */
export function parseHundredths(text: string): Hundredths {
  return toSafeNumber(parseScaled(text, 2, "number"), "Number") as Hundredths;
}

/** Formats 1250 as `"12.50"`, like the old `Numeric(·,2)` columns. */
export function toHundredthsString(value: Hundredths): string {
  return formatScaled(BigInt(value), 2);
}
