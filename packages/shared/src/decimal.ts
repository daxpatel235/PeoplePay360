/**
 * Exact conversion between decimal text and scaled integers, shared by money, percentages and
 * quantities.
 * Internal to `packages/shared`; use the typed helpers in `money.ts` and `quantity.ts`.
 */

/** Base class for every "this is not a valid number" error from the shared helpers. */
export class DecimalError extends Error {
  override name = "DecimalError";
}

type ErrorClass = new (message: string) => DecimalError;

const DECIMAL_PATTERN = /^([+-])?(\d+)(?:\.(\d+))?$/;

/** Parses a plain decimal string into a scaled BigInt. Rejects more than `places` decimals. */
export function parseScaled(
  text: string,
  places: number,
  what: string,
  ErrorType: ErrorClass = DecimalError,
): bigint {
  const match = DECIMAL_PATTERN.exec(text.trim());
  if (!match) throw new ErrorType(`Not a valid ${what}: "${text}"`);
  const [, sign, whole = "0", fraction = ""] = match;
  if (fraction.length > places) {
    throw new ErrorType(`A ${what} can have at most ${places} decimal places: "${text}"`);
  }
  const scaled = BigInt(whole + fraction.padEnd(places, "0"));
  return sign === "-" ? -scaled : scaled;
}

/** Formats a scaled BigInt with exactly `places` decimals: (12345n, 2) → "123.45". */
export function formatScaled(value: bigint, places: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(places + 1, "0");
  const whole = digits.slice(0, digits.length - places);
  const fraction = digits.slice(digits.length - places);
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

/** Converts a scaled BigInt to a number, throwing if it is outside the safe integer range. */
export function toSafeNumber(value: bigint, what: string, ErrorType: ErrorClass = DecimalError) {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new ErrorType(`${what} is too large`);
  }
  return Number(value);
}
