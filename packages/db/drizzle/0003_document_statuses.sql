PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_employee_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`document_type` text NOT NULL,
	`document_name` text NOT NULL,
	`file_url` text,
	`file_size_bytes` integer,
	`status` text DEFAULT 'VERIFIED' NOT NULL,
	`expiry_date` text,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "ck_employee_documents_type" CHECK("document_type" IN ('ID_PROOF', 'CONTRACT', 'TAX_FORM', 'RESUME', 'CERTIFICATE', 'OTHER')),
	CONSTRAINT "ck_employee_documents_status" CHECK("status" IN ('PENDING_REVIEW', 'VERIFIED', 'REJECTED', 'EXPIRED')),
	CONSTRAINT "ck_employee_documents_size" CHECK("file_size_bytes" IS NULL OR "file_size_bytes" >= 0),
	CONSTRAINT "ck_employee_documents_expiry" CHECK("expiry_date" IS NULL OR date("expiry_date") IS "expiry_date")
);
--> statement-breakpoint
INSERT INTO `__new_employee_documents`("id", "organization_id", "employee_id", "document_type", "document_name", "file_url", "file_size_bytes", "status", "expiry_date", "notes", "created_at", "updated_at") SELECT "id", "organization_id", "employee_id", "document_type", "document_name", "file_url", "file_size_bytes", "status", "expiry_date", "notes", "created_at", "updated_at" FROM `employee_documents`;--> statement-breakpoint
DROP TABLE `employee_documents`;--> statement-breakpoint
ALTER TABLE `__new_employee_documents` RENAME TO `employee_documents`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `ix_employee_documents_org_employee` ON `employee_documents` (`organization_id`,`employee_id`);--> statement-breakpoint
CREATE INDEX `ix_employee_documents_employee` ON `employee_documents` (`employee_id`);