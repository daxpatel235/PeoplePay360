/**
 * Calendar dates as `YYYY-MM-DD` strings (local business dates, no time zone), as in the database.
 * Day numbers, weekdays (Monday = 0), min/max, inclusive day counts and range overlap.
 */

export type IsoDate = string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Days since 1970-01-01 for a valid ISO date; throws on anything else (e.g. 2026-02-30). */
export function toDayNumber(date: IsoDate): number {
  const match = ISO_DATE.exec(date);
  if (!match) throw new RangeError(`Not an ISO date: "${date}"`);
  const [, y, m, d] = match;
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d));
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== Number(y) ||
    check.getUTCMonth() !== Number(m) - 1 ||
    check.getUTCDate() !== Number(d)
  ) {
    throw new RangeError(`Not a real date: "${date}"`);
  }
  return ms / DAY_MS;
}

export function fromDayNumber(day: number): IsoDate {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Python's `date.weekday()`: Monday = 0 … Sunday = 6. */
export function weekdayOfDayNumber(day: number): number {
  // 1970-01-01 was a Thursday (weekday 3).
  return (((day + 3) % 7) + 7) % 7;
}

export function weekday(date: IsoDate): number {
  return weekdayOfDayNumber(toDayNumber(date));
}

export function maxDate(...dates: IsoDate[]): IsoDate {
  return dates.reduce((a, b) => (b > a ? b : a));
}

export function minDate(...dates: IsoDate[]): IsoDate {
  return dates.reduce((a, b) => (b < a ? b : a));
}

/** Inclusive day count between two dates (0 when `end` is before `start`). */
export function daysInclusive(start: IsoDate, end: IsoDate): number {
  return Math.max(toDayNumber(end) - toDayNumber(start) + 1, 0);
}

/** True when the inclusive ranges share at least one day. A `null` end is open-ended. */
export function rangesOverlap(
  aStart: IsoDate,
  aEnd: IsoDate | null,
  bStart: IsoDate,
  bEnd: IsoDate | null,
): boolean {
  return (aEnd === null || aEnd >= bStart) && (bEnd === null || bEnd >= aStart);
}
