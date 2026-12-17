/**
 * Lifecycle bodies used by every domain (archive, set active, duplicate) and the list query string.
 * Paging (25 by default, at most 200), search, sort and `includeArchived`. Old `schemas/common.py`.
 */
import { z } from "zod";
import { optionalText, queryBool, queryInt, requiredText } from "./fields.js";

/** Body of every archive action. Nothing is hard-deleted; archiving replaces delete. */
export const archiveSchema = z.strictObject({
  reason: optionalText(255),
});
export type ArchiveBody = z.output<typeof archiveSchema>;

/** Activate/deactivate. Separate from archiving: inactive things stay visible but aren't offered for new work. */
export const setActiveSchema = z.strictObject({
  isActive: z.boolean({ error: "Must be true or false." }),
});
export type SetActiveBody = z.output<typeof setActiveSchema>;

/** Duplicate a structure, schedule or rule under a fresh unique code. */
export const duplicateSchema = z.strictObject({
  code: requiredText(50),
  /** Defaults to the source's name with "(copy)" appended. */
  name: optionalText(150),
});
export type DuplicateBody = z.output<typeof duplicateSchema>;

export const PAGE_SIZE_DEFAULT = 25;
export const PAGE_SIZE_MAX = 200;

/**
 * Query string of every list endpoint. Not strict: each route `.extend()`s it with its own filters.
 * Archived rows are hidden unless `includeArchived=true`.
 */
export const listQuerySchema = z.object({
  page: queryInt().min(1, { error: "Must be 1 or more." }).default(1),
  pageSize: queryInt()
    .min(1, { error: "Must be 1 or more." })
    .max(PAGE_SIZE_MAX, { error: `At most ${PAGE_SIZE_MAX}.` })
    .default(PAGE_SIZE_DEFAULT),
  search: z.string().trim().max(100, { error: "At most 100 characters." }).optional(),
  sortBy: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9]{0,49}$/, { error: "Unknown sort field." })
    .optional(),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
  includeArchived: queryBool().default(false),
});
export type ListQuery = z.output<typeof listQuerySchema>;
