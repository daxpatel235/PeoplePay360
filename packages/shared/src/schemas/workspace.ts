/**
 * Bodies for documents (record, upload fields, review), onboarding tasks, jobs and candidates.
 * No body ever carries a file path: files arrive only through the upload route.
 */
import { z } from "zod";
import {
  CANDIDATE_STATUSES,
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  EMPLOYEE_TYPES,
  JOB_STATUSES,
  ONBOARDING_CATEGORIES,
} from "../enums.js";
import { email, id, optionalDate, optionalId, optionalText, requiredText } from "./fields.js";

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

/**
 * Metadata only. There is deliberately no file path or URL: files arrive only through the upload
 * endpoint, which names them from server-generated ids. (The old app once accepted `file_url`
 * here, which let a user point their own row at a colleague's file and download it.)
 */
export const documentCreateSchema = z.strictObject({
  employeeId: id(),
  documentType: z.enum(DOCUMENT_TYPES),
  documentName: requiredText(255),
  expiryDate: optionalDate(),
  notes: optionalText(2000),
});
export type DocumentCreate = z.output<typeof documentCreateSchema>;

/**
 * The text fields sent with an uploaded file (multipart form). The file itself is checked by the
 * server: extension, size and content. The name defaults to the file's own name.
 */
export const documentUploadSchema = z.strictObject({
  employeeId: id(),
  documentType: z.enum(DOCUMENT_TYPES).default("OTHER"),
  documentName: optionalText(255),
  expiryDate: optionalDate(),
  notes: optionalText(2000),
});
export type DocumentUpload = z.output<typeof documentUploadSchema>;

/** HR verifies or rejects a submitted document. */
export const documentStatusSchema = z.strictObject({
  status: z.enum(DOCUMENT_STATUSES),
  notes: optionalText(2000),
});
export type DocumentStatusChange = z.output<typeof documentStatusSchema>;

// ---------------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------------

export const onboardingTaskCreateSchema = z.strictObject({
  employeeId: id(),
  title: requiredText(200),
  category: z.enum(ONBOARDING_CATEGORIES).default("HR"),
  dueDate: optionalDate(),
  assignedTo: optionalText(200),
  notes: optionalText(2000),
});
export type OnboardingTaskCreate = z.output<typeof onboardingTaskCreateSchema>;

// ---------------------------------------------------------------------------
// Recruitment
// ---------------------------------------------------------------------------

export const jobCreateSchema = z.strictObject({
  title: requiredText(150),
  department: requiredText(100),
  openings: z
    .number()
    .int({ error: "Whole numbers only." })
    .min(1, { error: "At least 1." })
    .max(10_000)
    .default(1),
  employmentType: z.enum(EMPLOYEE_TYPES).default("FULL_TIME"),
  location: optionalText(150),
  status: z.enum(JOB_STATUSES).default("OPEN"),
  description: optionalText(10_000),
  requirements: optionalText(10_000),
});
export type JobCreate = z.output<typeof jobCreateSchema>;

const rating = () =>
  z
    .number()
    .int({ error: "Whole stars only." })
    .min(1, { error: "1 to 5." })
    .max(5, { error: "1 to 5." });

/** A link to a resume hosted elsewhere (http or https only). */
const resumeUrl = () =>
  z
    .url({ protocol: /^https?$/, error: "Enter a web link starting with http:// or https://." })
    .max(500, { error: "At most 500 characters." });

export const candidateCreateSchema = z.strictObject({
  jobId: optionalId(),
  fullName: requiredText(200),
  email: email(),
  phone: optionalText(40),
  status: z.enum(CANDIDATE_STATUSES).default("APPLIED"),
  experienceYears: z
    .number()
    .int({ error: "Whole years only." })
    .min(0)
    .max(70)
    .nullable()
    .optional(),
  resumeUrl: resumeUrl().nullable().optional(),
  rating: rating().nullable().optional(),
  notes: optionalText(2000),
});
export type CandidateCreate = z.output<typeof candidateCreateSchema>;

export const candidateStatusSchema = z.strictObject({
  status: z.enum(CANDIDATE_STATUSES),
  rating: rating().nullable().optional(),
  notes: optionalText(2000),
});
export type CandidateStatusChange = z.output<typeof candidateStatusSchema>;
