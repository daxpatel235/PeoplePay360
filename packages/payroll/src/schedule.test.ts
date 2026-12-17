/**
 * Tests for dates and working-schedule maths.
 * Weekdays, day hours with half-even rounding, weekly hours, working days and expected hours.
 */
import { describe, expect, it } from "vitest";
import { ScheduleError } from "./errors.js";
import {
  dayDurationX100,
  expectedHoursX100,
  isWorkingDay,
  validateScheduleDays,
  weeklyHoursX100,
  workingDaysInPeriod,
  type Schedule,
  type ScheduleDay,
} from "./schedule.js";
import { daysInclusive, fromDayNumber, rangesOverlap, toDayNumber, weekday } from "./dates.js";

const day = (
  weekday: number,
  start: string | null,
  end: string | null,
  breakMinutes = 0,
): ScheduleDay => ({
  weekday,
  isWorkingDay: start !== null,
  startTime: start,
  endTime: end,
  breakMinutes,
});

/** Mon–Fri 09:30–18:30 with a 60-minute break: 8 h a day, 40 h a week. */
const STANDARD: Schedule = {
  weeklyHoursX100: 4000,
  days: [0, 1, 2, 3, 4, 5, 6].map((d) =>
    d < 5 ? day(d, "09:30:00", "18:30:00", 60) : day(d, null, null),
  ),
};

describe("dates", () => {
  it("uses Monday = 0 like Python's weekday()", () => {
    expect(weekday("2025-04-07")).toBe(0); // Monday
    expect(weekday("2025-04-13")).toBe(6); // Sunday
    expect(weekday("1970-01-01")).toBe(3); // Thursday
    expect(weekday("1969-12-29")).toBe(0); // before the epoch
  });

  it("refuses impossible dates", () => {
    expect(() => toDayNumber("2026-02-30")).toThrow(RangeError);
    expect(() => toDayNumber("2026-2-3")).toThrow(RangeError);
    expect(fromDayNumber(toDayNumber("2024-02-29"))).toBe("2024-02-29");
  });

  it("counts inclusive days and overlaps", () => {
    expect(daysInclusive("2025-04-01", "2025-04-30")).toBe(30);
    expect(daysInclusive("2025-04-30", "2025-04-01")).toBe(0);
    expect(rangesOverlap("2025-01-01", null, "2030-01-01", "2030-01-02")).toBe(true);
    expect(rangesOverlap("2025-01-01", "2025-01-31", "2025-02-01", null)).toBe(false);
  });
});

describe("working schedules", () => {
  it("computes day hours after the break, rounding half-even like the old app", () => {
    expect(dayDurationX100("09:30:00", "18:30:00", 60)).toBe(800);
    expect(dayDurationX100("09:00:00", "17:45:00", 37)).toBe(813); // 488 min = 8.1333… h
    expect(dayDurationX100("09:00", "09:00:18", 0)).toBe(0); // 0.005 h is a tie → even (0.00)
    expect(dayDurationX100("09:00", "09:00:54", 0)).toBe(2); // 0.015 h → 0.02
    expect(dayDurationX100(null, null, 0)).toBe(0);
  });

  it("refuses impossible days", () => {
    expect(() => dayDurationX100("18:00:00", "09:00:00", 0)).toThrow(
      "End time must be after start time.",
    );
    expect(() => dayDurationX100("09:00:00", "10:00:00", 61)).toThrow(
      "Break duration cannot exceed",
    );
    expect(() => dayDurationX100("25:00:00", "26:00:00", 0)).toThrow(ScheduleError);
  });

  it("validates a weekly pattern", () => {
    expect(() => validateScheduleDays(STANDARD.days)).not.toThrow();
    expect(() => validateScheduleDays([day(7, null, null)])).toThrow("Invalid weekday 7");
    expect(() => validateScheduleDays([day(1, null, null), day(1, null, null)])).toThrow(
      "Duplicate entry",
    );
    expect(() =>
      validateScheduleDays([
        { weekday: 2, isWorkingDay: true, startTime: null, endTime: null, breakMinutes: 0 },
      ]),
    ).toThrow("needs start and end times");
  });

  it("derives weekly hours from the days", () => {
    expect(weeklyHoursX100(STANDARD.days)).toBe(4000);
  });

  it("counts working days in a period", () => {
    expect(workingDaysInPeriod(STANDARD, "2025-04-01", "2025-04-30")).toBe(22);
    expect(workingDaysInPeriod(null, "2025-04-01", "2025-04-30")).toBe(22); // Mon–Fri fallback
    expect(workingDaysInPeriod(STANDARD, "2025-04-05", "2025-04-06")).toBe(0); // a weekend
    expect(workingDaysInPeriod(STANDARD, "2025-04-30", "2025-04-01")).toBe(0);
  });

  it("falls back to Mon–Fri for a schedule without working days", () => {
    const empty: Schedule = {
      weeklyHoursX100: 0,
      days: [0, 1, 2, 3, 4, 5, 6].map((d) => day(d, null, null)),
    };
    expect(workingDaysInPeriod(empty, "2025-04-01", "2025-04-30")).toBe(22);
    expect(isWorkingDay(empty, "2025-04-07")).toBe(true);
    expect(expectedHoursX100(empty, "2025-04-07")).toBe(0); // kept quirk, see expectedHoursX100
  });

  it("gives expected hours per date", () => {
    expect(expectedHoursX100(STANDARD, "2025-04-07")).toBe(800);
    expect(expectedHoursX100(STANDARD, "2025-04-12")).toBe(0);
    expect(expectedHoursX100(null, "2025-04-07")).toBe(800);
    expect(expectedHoursX100(null, "2025-04-12")).toBe(0);
  });
});
