/**
 * Working-schedule maths (old `services/schedule_service.py`): day hours, weekly hours, working
 * days in a period, expected hours for a date. Pure functions; quantities are hundredths (`x100`).
 */
import { toDayNumber, weekday, weekdayOfDayNumber, type IsoDate } from "./dates.js";
import { ScheduleError } from "./errors.js";

export interface ScheduleDay {
  /** 0 = Monday … 6 = Sunday. */
  weekday: number;
  isWorkingDay: boolean;
  /** `HH:MM:SS` (or `HH:MM`). */
  startTime: string | null;
  endTime: string | null;
  breakMinutes: number;
}

export interface Schedule {
  /** Stored, derived from the days by `weeklyHoursX100`. Used for HOURLY wages. */
  weeklyHoursX100: number;
  days: readonly ScheduleDay[];
}

/** Monday to Friday: the fallback when no schedule (or one with no working days) applies. */
const MON_TO_FRI: ReadonlySet<number> = new Set([0, 1, 2, 3, 4]);

const TIME = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

function secondsOfDay(time: string): number {
  const match = TIME.exec(time);
  if (!match) throw new ScheduleError(`Not a time of day: "${time}"`);
  const [, h, m, s = "0"] = match;
  const hours = Number(h);
  const minutes = Number(m);
  const seconds = Number(s);
  if (hours > 23 || minutes > 59 || seconds > 59) {
    throw new ScheduleError(`Not a time of day: "${time}"`);
  }
  return hours * 3600 + minutes * 60 + seconds;
}

/** `numerator / denominator` rounded half-even (Python's default `quantize`). Positive inputs. */
function divRoundHalfEven(numerator: number, denominator: number): number {
  const q = Math.floor(numerator / denominator);
  const twiceRemainder = (numerator - q * denominator) * 2;
  if (twiceRemainder > denominator || (twiceRemainder === denominator && q % 2 === 1)) {
    return q + 1;
  }
  return q;
}

/**
 * Net working hours for one day after the break, in hundredths, rounded half-even like the old
 * `day_duration_hours`. Throws when the day ends before it starts or the break is too long.
 */
export function dayDurationX100(
  start: string | null,
  end: string | null,
  breakMinutes: number,
): number {
  if (start === null || end === null) return 0;
  const startSeconds = secondsOfDay(start);
  const endSeconds = secondsOfDay(end);
  if (endSeconds <= startSeconds) throw new ScheduleError("End time must be after start time.");
  const grossSeconds = endSeconds - startSeconds;
  if (breakMinutes * 60 > grossSeconds) {
    throw new ScheduleError("Break duration cannot exceed the working duration.");
  }
  // hours × 100 = seconds / 36
  return divRoundHalfEven(grossSeconds - breakMinutes * 60, 36);
}

/** Checks a weekly pattern: weekdays 0–6, no duplicates, working days have valid times. */
export function validateScheduleDays(days: readonly ScheduleDay[]): void {
  const seen = new Set<number>();
  for (const day of days) {
    if (!Number.isInteger(day.weekday) || day.weekday < 0 || day.weekday > 6) {
      throw new ScheduleError(`Invalid weekday ${day.weekday}; must be 0-6.`);
    }
    if (seen.has(day.weekday))
      throw new ScheduleError(`Duplicate entry for weekday ${day.weekday}.`);
    seen.add(day.weekday);
    if (day.isWorkingDay) {
      if (day.startTime === null || day.endTime === null) {
        throw new ScheduleError(
          `Weekday ${day.weekday} is a working day and needs start and end times.`,
        );
      }
      dayDurationX100(day.startTime, day.endTime, day.breakMinutes);
    }
  }
}

/** Weekly hours derived from the day rows (never taken from input). */
export function weeklyHoursX100(days: readonly ScheduleDay[]): number {
  let total = 0;
  for (const day of days) {
    if (day.isWorkingDay) total += dayDurationX100(day.startTime, day.endTime, day.breakMinutes);
  }
  return total;
}

function workingWeekdays(schedule: Schedule | null): ReadonlySet<number> {
  if (schedule === null) return MON_TO_FRI;
  const working = new Set(schedule.days.filter((d) => d.isWorkingDay).map((d) => d.weekday));
  return working.size > 0 ? working : MON_TO_FRI;
}

/**
 * Scheduled working days in `[start, end]` (inclusive). Falls back to Mon–Fri when there is no
 * schedule or it has no working days, so payroll never divides by zero for a normal month.
 */
export function workingDaysInPeriod(
  schedule: Schedule | null,
  start: IsoDate,
  end: IsoDate,
): number {
  const weekdays = workingWeekdays(schedule);
  const first = toDayNumber(start);
  const last = toDayNumber(end);
  let count = 0;
  for (let day = first; day <= last; day++) {
    if (weekdays.has(weekdayOfDayNumber(day))) count++;
  }
  return count;
}

export function isWorkingDay(schedule: Schedule | null, date: IsoDate): boolean {
  return workingWeekdays(schedule).has(weekday(date));
}

/**
 * Scheduled hours for one date, in hundredths: 8 h on weekdays without a schedule; otherwise the
 * matching day row (0 if it is a day off or missing).
 *
 * Note (kept from the old app): a schedule with *no* working days counts Mon–Fri as working days
 * in `workingDaysInPeriod`, but expects 0 hours on them here.
 */
export function expectedHoursX100(schedule: Schedule | null, date: IsoDate): number {
  const day = weekday(date);
  if (schedule === null) return day < 5 ? 800 : 0;
  const row = schedule.days.find((d) => d.weekday === day);
  if (!row || !row.isWorkingDay) return 0;
  return dayDurationX100(row.startTime, row.endTime, row.breakMinutes);
}
