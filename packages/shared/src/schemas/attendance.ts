/**
 * Bodies for working schedules (with their days) and attendance records and corrections.
 * The schedule day checks from the old `schedule_service.py` run in the form, before saving.
 */
import { z } from "zod";
import { ATTENDANCE_STATUSES, SCHEDULE_TYPES } from "../enums.js";
import {
  id,
  isoDate,
  minutesOfDay,
  optionalText,
  requiredText,
  timeOfDay,
  timeZone,
} from "./fields.js";

// ---------------------------------------------------------------------------
// Working schedules
// ---------------------------------------------------------------------------

export const scheduleDaySchema = z
  .strictObject({
    /** 0 = Monday … 6 = Sunday. */
    weekday: z.number().int().min(0).max(6, { error: "Weekday must be 0 (Monday) to 6 (Sunday)." }),
    isWorkingDay: z.boolean().default(true),
    startTime: timeOfDay().nullable().optional(),
    endTime: timeOfDay().nullable().optional(),
    breakMinutes: z
      .number()
      .int({ error: "Whole minutes only." })
      .min(0, { error: "Must not be negative." })
      .default(0),
  })
  .superRefine((day, ctx) => {
    if (!day.isWorkingDay) return;
    if (!day.startTime || !day.endTime) {
      ctx.addIssue({
        code: "custom",
        path: [day.startTime ? "endTime" : "startTime"],
        message: "A working day needs a start and an end time.",
      });
      return;
    }
    const span = minutesOfDay(day.endTime) - minutesOfDay(day.startTime);
    if (span <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["endTime"],
        message: "End time must be after start time.",
      });
    } else if (day.breakMinutes > span) {
      ctx.addIssue({
        code: "custom",
        path: ["breakMinutes"],
        message: "The break can't be longer than the working time.",
      });
    }
  });
export type ScheduleDay = z.output<typeof scheduleDaySchema>;

const scheduleDays = z
  .array(scheduleDaySchema)
  .max(7, { error: "At most one entry per weekday." })
  .refine((days) => new Set(days.map((d) => d.weekday)).size === days.length, {
    error: "Each weekday can appear only once.",
  });

/** Weekly hours are derived from the days by the server, never taken from input. */
const scheduleFields = {
  name: requiredText(150),
  scheduleType: z.enum(SCHEDULE_TYPES),
  timezone: timeZone(),
  description: optionalText(1000),
  active: z.boolean(),
  days: scheduleDays,
};

export const workingScheduleCreateSchema = z.strictObject({
  ...scheduleFields,
  code: requiredText(50),
  scheduleType: scheduleFields.scheduleType.default("FIXED"),
  timezone: scheduleFields.timezone.default("Asia/Kolkata"),
  active: scheduleFields.active.default(true),
});
export type WorkingScheduleCreate = z.output<typeof workingScheduleCreateSchema>;

export const workingScheduleUpdateSchema = z.strictObject(scheduleFields).partial();
export type WorkingScheduleUpdate = z.output<typeof workingScheduleUpdateSchema>;

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------

/** HR records a day. Worked/expected/overtime hours and the status are computed by the server. */
export const attendanceCreateSchema = z.strictObject({
  employeeId: id(),
  date: isoDate(),
  checkIn: timeOfDay().nullable().optional(),
  checkOut: timeOfDay().nullable().optional(),
  /** Overrides the computed status. */
  status: z.enum(ATTENDANCE_STATUSES).optional(),
});
export type AttendanceCreate = z.output<typeof attendanceCreateSchema>;

/** Every edit of an existing record is a correction, so it must say why (attendance feeds payroll). */
export const attendanceCorrectionSchema = z.strictObject({
  checkIn: timeOfDay().nullable().optional(),
  checkOut: timeOfDay().nullable().optional(),
  status: z.enum(ATTENDANCE_STATUSES).optional(),
  correctionReason: requiredText(500),
});
export type AttendanceCorrection = z.output<typeof attendanceCorrectionSchema>;
