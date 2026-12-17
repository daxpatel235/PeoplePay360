/**
 * Workspace tables: employee documents, in-app mail, notifications.
 * Also onboarding tasks, recruitment jobs and candidates.
 */
import {
  CANDIDATE_STATUSES,
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  EMPLOYEE_TYPES,
  JOB_STATUSES,
  NOTIFICATION_TYPES,
  ONBOARDING_CATEGORIES,
  type CandidateStatus,
  type DocumentStatus,
  type DocumentType,
  type EmployeeType,
  type JobStatus,
  type NotificationType,
  type OnboardingCategory,
} from "@peoplepay360/shared";
import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { users } from "./auth.js";
import {
  bool,
  date,
  enumCheck,
  id,
  isoDate,
  nonNegative,
  organizationId,
  timestamp,
  timestamps,
} from "./columns.js";
import { employees } from "./hr.js";

export const employeeDocuments = sqliteTable(
  "employee_documents",
  {
    id: id(),
    organizationId: organizationId(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    documentType: text("document_type").$type<DocumentType>().notNull(),
    documentName: text("document_name").notNull(),
    /** Random storage key inside the uploads folder; never a user-supplied path. */
    fileUrl: text("file_url"),
    fileSizeBytes: integer("file_size_bytes"),
    status: text("status").$type<DocumentStatus>().notNull().default("VERIFIED"),
    expiryDate: date("expiry_date"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [
    index("ix_employee_documents_org_employee").on(t.organizationId, t.employeeId),
    index("ix_employee_documents_employee").on(t.employeeId),
    enumCheck("ck_employee_documents_type", "document_type", DOCUMENT_TYPES),
    enumCheck("ck_employee_documents_status", "status", DOCUMENT_STATUSES),
    nonNegative("ck_employee_documents_size", "file_size_bytes"),
    isoDate("ck_employee_documents_expiry", "expiry_date"),
  ],
);

/** In-app inbox (no SMTP). `category` is open text, e.g. "TIME_OFF_DECISION". */
export const mail = sqliteTable(
  "mail",
  {
    id: id(),
    organizationId: organizationId(),
    recipientUserId: text("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    senderName: text("sender_name").notNull(),
    category: text("category").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    relatedEntityType: text("related_entity_type"),
    relatedEntityId: text("related_entity_id"),
    readAt: timestamp("read_at"),
    ...timestamps(),
  },
  (t) => [
    index("ix_mail_recipient_created").on(t.recipientUserId, t.createdAt),
    index("ix_mail_org_category").on(t.organizationId, t.category),
  ],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: id(),
    organizationId: organizationId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    message: text("message").notNull(),
    notificationType: text("notification_type")
      .$type<NotificationType>()
      .notNull()
      .default("ALERT"),
    linkUrl: text("link_url"),
    isRead: bool("is_read").notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    index("ix_notifications_user_read").on(t.userId, t.isRead, t.createdAt),
    index("ix_notifications_org").on(t.organizationId),
    enumCheck("ck_notifications_type", "notification_type", NOTIFICATION_TYPES),
  ],
);

export const onboardingTasks = sqliteTable(
  "onboarding_tasks",
  {
    id: id(),
    organizationId: organizationId(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    category: text("category").$type<OnboardingCategory>().notNull().default("HR"),
    dueDate: date("due_date"),
    isCompleted: bool("is_completed").notNull().default(false),
    completedAt: timestamp("completed_at"),
    assignedTo: text("assigned_to"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [
    index("ix_onboarding_tasks_org_employee").on(t.organizationId, t.employeeId),
    index("ix_onboarding_tasks_employee").on(t.employeeId),
    enumCheck("ck_onboarding_tasks_category", "category", ONBOARDING_CATEGORIES),
    isoDate("ck_onboarding_tasks_due", "due_date"),
  ],
);

export const recruitmentJobs = sqliteTable(
  "recruitment_jobs",
  {
    id: id(),
    organizationId: organizationId(),
    title: text("title").notNull(),
    department: text("department").notNull(),
    openings: integer("openings").notNull().default(1),
    employmentType: text("employment_type").$type<EmployeeType>().notNull().default("FULL_TIME"),
    location: text("location"),
    status: text("status").$type<JobStatus>().notNull().default("OPEN"),
    description: text("description"),
    requirements: text("requirements"),
    ...timestamps(),
  },
  (t) => [
    index("ix_recruitment_jobs_org_status").on(t.organizationId, t.status),
    nonNegative("ck_recruitment_jobs_openings", "openings"),
    enumCheck("ck_recruitment_jobs_employment_type", "employment_type", EMPLOYEE_TYPES),
    enumCheck("ck_recruitment_jobs_status", "status", JOB_STATUSES),
  ],
);

export const candidates = sqliteTable(
  "candidates",
  {
    id: id(),
    organizationId: organizationId(),
    jobId: text("job_id").references(() => recruitmentJobs.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    status: text("status").$type<CandidateStatus>().notNull().default("APPLIED"),
    experienceYears: integer("experience_years"),
    resumeUrl: text("resume_url"),
    rating: integer("rating"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [
    index("ix_candidates_org_status").on(t.organizationId, t.status),
    index("ix_candidates_job").on(t.jobId),
    enumCheck("ck_candidates_status", "status", CANDIDATE_STATUSES),
    nonNegative("ck_candidates_experience", "experience_years"),
    check("ck_candidates_rating", sql.raw(`"rating" IS NULL OR "rating" BETWEEN 1 AND 5`)),
  ],
);
