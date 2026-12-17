/**
 * Response formatting (ADR 0008): stored integers go back out as decimal text, timestamps as ISO
 * strings. Every route serializes through these, so the wire format can't drift per module.
 */
import {
  hundredths,
  milliPercent,
  paise,
  toHundredthsString,
  toPercentString,
  toRupeeString,
} from "@peoplepay360/shared";

/** Paise → `"1234.50"`. */
export function money(value: number): string;
export function money(value: number | null): string | null;
export function money(value: number | null): string | null {
  return value === null ? null : toRupeeString(paise(value));
}

/** Thousandths of a percent → `"12.500"`. */
export function percent(value: number): string;
export function percent(value: number | null): string | null;
export function percent(value: number | null): string | null {
  return value === null ? null : toPercentString(milliPercent(value));
}

/** Hundredths (hours/days) → `"7.50"`. */
export function quantity(value: number): string;
export function quantity(value: number | null): string | null;
export function quantity(value: number | null): string | null {
  return value === null ? null : toHundredthsString(hundredths(value));
}

/** A timestamp → ISO 8601 UTC. */
export function timestamp(value: Date): string;
export function timestamp(value: Date | null): string | null;
export function timestamp(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}
