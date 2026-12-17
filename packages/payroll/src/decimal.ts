/**
 * Exact decimal arithmetic that behaves like Python's `decimal` module, which the old engine used.
 * Helpers for the two roundings: half-even for bare `quantize()`, half-up for payslip line amounts.
 *
 * Default context: 28 significant digits, `ROUND_HALF_EVEN` on every operation, `//` and `%`
 * truncating toward zero, exponents limited to ±999999.
 *
 * Two kinds of rounding exist, and mixing them up is off by a paisa:
 * - `quantizeHalfEven`: the old code's bare `.quantize()` (wage ÷ 12, leave split, attendance ratio,
 *   day hours). It uses the context's half-even rounding.
 * - `toPaiseHalfUp`: every money line amount (`money()` in the old engine). Half-up, ties away from zero.
 */
import DecimalJs from "decimal.js";
import { MoneyError } from "@peoplepay360/shared";

export const PyDecimal = DecimalJs.clone({
  precision: 28,
  rounding: DecimalJs.ROUND_HALF_EVEN,
  modulo: DecimalJs.ROUND_DOWN,
  maxE: 999_999,
  minE: -999_999,
  toExpNeg: -7,
  toExpPos: 21,
});
export type Dec = DecimalJs;

export const ZERO: Dec = new PyDecimal(0);
export const ONE: Dec = new PyDecimal(1);

export function dec(value: string | number | bigint | Dec): Dec {
  return new PyDecimal(value);
}

/** `value / 10^places` exactly, e.g. `(1250, 2)` → 12.5. For paise, `*_x100` and `*_milli` integers. */
export function fromScaled(value: number | bigint, places: number): Dec {
  return new PyDecimal(`${value.toString()}e-${places}`);
}

/** Like Python's `-x`: negation applies the context, so a 29-digit operand is rounded. */
export function negate(value: Dec): Dec {
  return value.neg().toSignificantDigits(28);
}

/** Like Python's `abs(x)` on a Decimal: rounded to the context. */
export function absolute(value: Dec): Dec {
  return value.abs().toSignificantDigits(28);
}

/** Python `Decimal.quantize(Decimal("1e-places"))` with the default (half-even) rounding. */
export function quantizeHalfEven(value: Dec, places: number): Dec {
  return value.toDecimalPlaces(places, DecimalJs.ROUND_HALF_EVEN);
}

/** Converts a value that is already a whole number of `10^-places` units to that integer. */
export function toScaledInteger(value: Dec, places: number, what = "Value"): number {
  const scaled = value.times(new PyDecimal(`1e${places}`));
  if (!scaled.isFinite() || !scaled.isInteger()) {
    throw new MoneyError(`${what} ${value.toString()} has more than ${places} decimal places`);
  }
  const result = Number(scaled.toFixed(0));
  if (!Number.isSafeInteger(result)) throw new MoneyError(`${what} is too large`);
  return result;
}

/** A money amount rounded half-up to whole paise, like the old engine's `money()`. */
export function toPaiseHalfUp(value: Dec): number {
  if (!value.isFinite()) throw new MoneyError("Amount is not a finite number");
  const result = Number(value.toDecimalPlaces(2, DecimalJs.ROUND_HALF_UP).times(100).toFixed(0));
  if (!Number.isSafeInteger(result)) throw new MoneyError("Amount is too large");
  // -0 would print as "0.00" anyway, but keep the integer canonical.
  return result === 0 ? 0 : result;
}

/** Hundredths (days/hours) → `Dec`. */
export function fromX100(value: number): Dec {
  return fromScaled(value, 2);
}

/** Paise → rupees as a `Dec` (exact). */
export function fromPaise(value: number): Dec {
  return fromScaled(value, 2);
}
