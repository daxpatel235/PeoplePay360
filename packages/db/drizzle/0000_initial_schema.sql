CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`user_id` text,
	`actor_name` text,
	`action` text NOT NULL,
	`entity_type` text,
	`entity_id` text,
	`old_values` text,
	`new_values` text,
	`ip_address` text,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ix_audit_logs_org_created` ON `audit_logs` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ix_audit_logs_entity` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `ix_audit_logs_user` ON `audit_logs` (`user_id`);--> statement-breakpoint
CREATE INDEX `ix_audit_logs_action` ON `audit_logs` (`action`);--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_organizations_slug` ON `organizations` (`slug`);--> statement-breakpoint
CREATE TABLE `user_roles` (
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `role`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_user_roles_role" CHECK("role" IN ('ADMIN', 'HR_MANAGER', 'HR_PAYROLL_MANAGER', 'HR_PAYROLL_USER', 'USER'))
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`full_name` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`last_login_at` integer,
	`managed_by_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`managed_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_users_email_lower" CHECK("email" = lower("email"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_users_email` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `ix_users_organization` ON `users` (`organization_id`);--> statement-breakpoint
CREATE INDEX `ix_users_managed_by` ON `users` (`managed_by_id`);--> statement-breakpoint
CREATE TABLE `attendance` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`date` text NOT NULL,
	`check_in` text,
	`check_out` text,
	`worked_hours_x100` integer DEFAULT 0 NOT NULL,
	`expected_hours_x100` integer DEFAULT 0 NOT NULL,
	`overtime_hours_x100` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'PRESENT' NOT NULL,
	`correction_reason` text,
	`corrected_by` text,
	`corrected_at` integer,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`archived_by` text,
	`archive_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`corrected_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`archived_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_attendance_status" CHECK("status" IN ('PRESENT', 'LATE', 'ABSENT', 'HALF_DAY', 'OVERTIME', 'MISSING_CHECKOUT', 'CORRECTED')),
	CONSTRAINT "ck_attendance_worked" CHECK("worked_hours_x100" IS NULL OR "worked_hours_x100" >= 0),
	CONSTRAINT "ck_attendance_expected" CHECK("expected_hours_x100" IS NULL OR "expected_hours_x100" >= 0),
	CONSTRAINT "ck_attendance_overtime" CHECK("overtime_hours_x100" IS NULL OR "overtime_hours_x100" >= 0),
	CONSTRAINT "ck_attendance_date" CHECK("date" IS NULL OR date("date") IS "date"),
	CONSTRAINT "ck_attendance_check_in" CHECK("check_in" IS NULL OR time("check_in") IS "check_in"),
	CONSTRAINT "ck_attendance_check_out" CHECK("check_out" IS NULL OR time("check_out") IS "check_out")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_attendance_employee_date_live` ON `attendance` (`employee_id`,`date`) WHERE "is_archived" = 0;--> statement-breakpoint
CREATE INDEX `ix_attendance_org_date` ON `attendance` (`organization_id`,`date`);--> statement-breakpoint
CREATE INDEX `ix_attendance_employee_date` ON `attendance` (`employee_id`,`date`);--> statement-breakpoint
CREATE INDEX `ix_attendance_org_status` ON `attendance` (`organization_id`,`status`);--> statement-breakpoint
CREATE TABLE `contracts` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`contract_number` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`wage_paise` integer NOT NULL,
	`wage_type` text DEFAULT 'MONTHLY' NOT NULL,
	`department` text,
	`job_position` text,
	`employment_type` text DEFAULT 'FULL_TIME' NOT NULL,
	`salary_structure_id` text,
	`working_schedule_id` text,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`terms` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`archived_by` text,
	`archive_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`salary_structure_id`) REFERENCES `salary_structures`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`working_schedule_id`) REFERENCES `working_schedules`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`archived_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_contracts_wage" CHECK("wage_paise" IS NULL OR "wage_paise" >= 0),
	CONSTRAINT "ck_contracts_wage_type" CHECK("wage_type" IN ('MONTHLY', 'ANNUAL', 'HOURLY', 'DAILY')),
	CONSTRAINT "ck_contracts_employment_type" CHECK("employment_type" IN ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN')),
	CONSTRAINT "ck_contracts_status" CHECK("status" IN ('DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED', 'CANCELLED')),
	CONSTRAINT "ck_contracts_start" CHECK("start_date" IS NULL OR date("start_date") IS "start_date"),
	CONSTRAINT "ck_contracts_end" CHECK("end_date" IS NULL OR date("end_date") IS "end_date"),
	CONSTRAINT "ck_contracts_date_order" CHECK("end_date" IS NULL OR "end_date" >= "start_date")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_contracts_org_number` ON `contracts` (`organization_id`,`contract_number`);--> statement-breakpoint
CREATE INDEX `ix_contracts_employee_dates` ON `contracts` (`employee_id`,`start_date`,`end_date`);--> statement-breakpoint
CREATE INDEX `ix_contracts_org_status` ON `contracts` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `ix_contracts_structure` ON `contracts` (`salary_structure_id`);--> statement-breakpoint
CREATE INDEX `ix_contracts_schedule` ON `contracts` (`working_schedule_id`);--> statement-breakpoint
CREATE TABLE `employees` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`employee_code` text NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text,
	`date_of_birth` text,
	`gender` text,
	`hire_date` text NOT NULL,
	`termination_date` text,
	`department` text NOT NULL,
	`job_position` text NOT NULL,
	`employee_type` text DEFAULT 'FULL_TIME' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`manager_id` text,
	`address` text,
	`city` text,
	`state` text,
	`country` text,
	`postal_code` text,
	`bank_name` text,
	`bank_account_number` text,
	`bank_account_holder` text,
	`bank_identifier` text,
	`tax_identifier` text,
	`avatar_url` text,
	`working_schedule_id` text,
	`user_id` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`archived_by` text,
	`archive_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`manager_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`working_schedule_id`) REFERENCES `working_schedules`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`archived_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_employees_type" CHECK("employee_type" IN ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN')),
	CONSTRAINT "ck_employees_status" CHECK("status" IN ('ACTIVE', 'INACTIVE', 'ON_LEAVE', 'TERMINATED')),
	CONSTRAINT "ck_employees_dob" CHECK("date_of_birth" IS NULL OR date("date_of_birth") IS "date_of_birth"),
	CONSTRAINT "ck_employees_hire_date" CHECK("hire_date" IS NULL OR date("hire_date") IS "hire_date"),
	CONSTRAINT "ck_employees_termination_date" CHECK("termination_date" IS NULL OR date("termination_date") IS "termination_date"),
	CONSTRAINT "ck_employees_termination_order" CHECK("termination_date" IS NULL OR "termination_date" >= "hire_date")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_employees_org_code` ON `employees` (`organization_id`,`employee_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_employees_org_email` ON `employees` (`organization_id`,`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_employees_user` ON `employees` (`user_id`);--> statement-breakpoint
CREATE INDEX `ix_employees_org_department_status` ON `employees` (`organization_id`,`department`,`status`);--> statement-breakpoint
CREATE INDEX `ix_employees_org_status` ON `employees` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `ix_employees_org_name` ON `employees` (`organization_id`,`last_name`,`first_name`);--> statement-breakpoint
CREATE INDEX `ix_employees_manager` ON `employees` (`manager_id`);--> statement-breakpoint
CREATE INDEX `ix_employees_schedule` ON `employees` (`working_schedule_id`);--> statement-breakpoint
CREATE TABLE `time_off_allocations` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`time_off_type_id` text NOT NULL,
	`allocated_amount_x100` integer NOT NULL,
	`taken_amount_x100` integer DEFAULT 0 NOT NULL,
	`validity_start` text NOT NULL,
	`validity_end` text,
	`status` text DEFAULT 'CONFIRMED' NOT NULL,
	`approved_by` text,
	`approved_at` integer,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`time_off_type_id`) REFERENCES `time_off_types`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_time_off_allocations_allocated" CHECK("allocated_amount_x100" IS NULL OR "allocated_amount_x100" >= 0),
	CONSTRAINT "ck_time_off_allocations_status" CHECK("status" IN ('DRAFT', 'CONFIRMED', 'EXPIRED', 'CANCELLED')),
	CONSTRAINT "ck_time_off_allocations_start" CHECK("validity_start" IS NULL OR date("validity_start") IS "validity_start"),
	CONSTRAINT "ck_time_off_allocations_end" CHECK("validity_end" IS NULL OR date("validity_end") IS "validity_end"),
	CONSTRAINT "ck_time_off_allocations_order" CHECK("validity_end" IS NULL OR "validity_end" >= "validity_start")
);
--> statement-breakpoint
CREATE INDEX `ix_time_off_allocations_employee_type` ON `time_off_allocations` (`employee_id`,`time_off_type_id`);--> statement-breakpoint
CREATE INDEX `ix_time_off_allocations_type` ON `time_off_allocations` (`time_off_type_id`);--> statement-breakpoint
CREATE TABLE `time_off_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`employee_id` text NOT NULL,
	`time_off_type_id` text NOT NULL,
	`allocation_id` text,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`duration_x100` integer NOT NULL,
	`reason` text,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`approved_by` text,
	`approved_at` integer,
	`rejection_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`time_off_type_id`) REFERENCES `time_off_types`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`allocation_id`) REFERENCES `time_off_allocations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`approved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_time_off_requests_duration" CHECK("duration_x100" IS NULL OR "duration_x100" >= 0),
	CONSTRAINT "ck_time_off_requests_status" CHECK("status" IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REFUSED', 'CANCELLED')),
	CONSTRAINT "ck_time_off_requests_start" CHECK("start_date" IS NULL OR date("start_date") IS "start_date"),
	CONSTRAINT "ck_time_off_requests_end" CHECK("end_date" IS NULL OR date("end_date") IS "end_date"),
	CONSTRAINT "ck_time_off_requests_order" CHECK("end_date" IS NULL OR "end_date" >= "start_date")
);
--> statement-breakpoint
CREATE INDEX `ix_time_off_requests_employee_dates` ON `time_off_requests` (`employee_id`,`start_date`,`end_date`);--> statement-breakpoint
CREATE INDEX `ix_time_off_requests_status` ON `time_off_requests` (`status`);--> statement-breakpoint
CREATE INDEX `ix_time_off_requests_type` ON `time_off_requests` (`time_off_type_id`);--> statement-breakpoint
CREATE INDEX `ix_time_off_requests_allocation` ON `time_off_requests` (`allocation_id`);--> statement-breakpoint
CREATE TABLE `time_off_types` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`unit` text DEFAULT 'DAYS' NOT NULL,
	`requires_allocation` integer DEFAULT true NOT NULL,
	`requires_approval` integer DEFAULT true NOT NULL,
	`payroll_integration` integer DEFAULT true NOT NULL,
	`is_paid` integer DEFAULT true NOT NULL,
	`allow_negative_balance` integer DEFAULT false NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`description` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`archived_by` text,
	`archive_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`archived_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_time_off_types_unit" CHECK("unit" IN ('DAYS', 'HOURS'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_time_off_types_org_code` ON `time_off_types` (`organization_id`,`code`);--> statement-breakpoint
CREATE TABLE `working_schedule_days` (
	`id` text PRIMARY KEY NOT NULL,
	`working_schedule_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`is_working_day` integer DEFAULT true NOT NULL,
	`start_time` text,
	`end_time` text,
	`break_minutes` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`working_schedule_id`) REFERENCES `working_schedules`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "ck_working_schedule_days_weekday" CHECK("weekday" BETWEEN 0 AND 6),
	CONSTRAINT "ck_working_schedule_days_break" CHECK("break_minutes" IS NULL OR "break_minutes" >= 0),
	CONSTRAINT "ck_working_schedule_days_start" CHECK("start_time" IS NULL OR time("start_time") IS "start_time"),
	CONSTRAINT "ck_working_schedule_days_end" CHECK("end_time" IS NULL OR time("end_time") IS "end_time")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_working_schedule_days_weekday` ON `working_schedule_days` (`working_schedule_id`,`weekday`);--> statement-breakpoint
CREATE TABLE `working_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`schedule_type` text DEFAULT 'FIXED' NOT NULL,
	`timezone` text DEFAULT 'Asia/Kolkata' NOT NULL,
	`weekly_hours_x100` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`description` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`archived_by` text,
	`archive_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`archived_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_working_schedules_type" CHECK("schedule_type" IN ('FIXED', 'FLEXIBLE', 'SHIFT_BASED', 'REMOTE')),
	CONSTRAINT "ck_working_schedules_weekly_hours" CHECK("weekly_hours_x100" IS NULL OR "weekly_hours_x100" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_working_schedules_org_code` ON `working_schedules` (`organization_id`,`code`);--> statement-breakpoint
CREATE TABLE `departments` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`description` text,
	`manager_name` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_departments_org_name` ON `departments` (`organization_id`,`name`);--> statement-breakpoint
CREATE TABLE `designations` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`title` text NOT NULL,
	`department` text NOT NULL,
	`level` text DEFAULT 'Mid-Level' NOT NULL,
	`description` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_designations_org_title` ON `designations` (`organization_id`,`title`);--> statement-breakpoint
CREATE TABLE `locations` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`address` text,
	`city` text NOT NULL,
	`state` text,
	`country` text DEFAULT 'India' NOT NULL,
	`postal_code` text,
	`is_headquarters` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_locations_org_name` ON `locations` (`organization_id`,`name`);--> statement-breakpoint
CREATE TABLE `email_delivery_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`payslip_id` text,
	`recipient` text NOT NULL,
	`subject` text NOT NULL,
	`status` text NOT NULL,
	`mode` text NOT NULL,
	`error` text,
	`sent_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`payslip_id`) REFERENCES `payslips`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ix_email_delivery_logs_payslip` ON `email_delivery_logs` (`payslip_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`payslip_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`payment_date` text,
	`payment_method` text DEFAULT 'BANK_TRANSFER' NOT NULL,
	`transaction_reference` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`payslip_id`) REFERENCES `payslips`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "ck_payments_method" CHECK("payment_method" IN ('BANK_TRANSFER', 'CHEQUE', 'CASH', 'OTHER')),
	CONSTRAINT "ck_payments_status" CHECK("status" IN ('PENDING', 'PROCESSING', 'PAID', 'FAILED')),
	CONSTRAINT "ck_payments_date" CHECK("payment_date" IS NULL OR date("payment_date") IS "payment_date")
);
--> statement-breakpoint
CREATE INDEX `ix_payments_payslip` ON `payments` (`payslip_id`);--> statement-breakpoint
CREATE INDEX `ix_payments_employee` ON `payments` (`employee_id`);--> statement-breakpoint
CREATE INDEX `ix_payments_status` ON `payments` (`status`);--> statement-breakpoint
CREATE TABLE `payruns` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`reference` text NOT NULL,
	`salary_structure_id` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`employee_count` integer DEFAULT 0 NOT NULL,
	`total_gross_paise` integer DEFAULT 0 NOT NULL,
	`total_deductions_paise` integer DEFAULT 0 NOT NULL,
	`total_net_paise` integer DEFAULT 0 NOT NULL,
	`created_by` text,
	`computed_at` integer,
	`validated_at` integer,
	`validated_by` text,
	`paid_at` integer,
	`paid_by` text,
	`warnings` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`salary_structure_id`) REFERENCES `salary_structures`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`validated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`paid_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_payruns_status" CHECK("status" IN ('DRAFT', 'COMPUTED', 'VALIDATED', 'PAID', 'CANCELLED')),
	CONSTRAINT "ck_payruns_period_start" CHECK("period_start" IS NULL OR date("period_start") IS "period_start"),
	CONSTRAINT "ck_payruns_period_end" CHECK("period_end" IS NULL OR date("period_end") IS "period_end"),
	CONSTRAINT "ck_payruns_period_order" CHECK("period_end" IS NULL OR "period_end" >= "period_start")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payruns_org_reference` ON `payruns` (`organization_id`,`reference`);--> statement-breakpoint
CREATE INDEX `ix_payruns_org_period` ON `payruns` (`organization_id`,`period_start`,`period_end`);--> statement-breakpoint
CREATE INDEX `ix_payruns_org_status` ON `payruns` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `ix_payruns_structure` ON `payruns` (`salary_structure_id`);--> statement-breakpoint
CREATE TABLE `payslip_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`payslip_id` text NOT NULL,
	`salary_rule_id` text,
	`rule_name_snapshot` text NOT NULL,
	`rule_code_snapshot` text NOT NULL,
	`category` text NOT NULL,
	`sequence` integer NOT NULL,
	`base_paise` integer,
	`percentage_milli` integer,
	`amount_paise` integer NOT NULL,
	`computation_type_snapshot` text NOT NULL,
	`formula_snapshot` text,
	`explanation` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`payslip_id`) REFERENCES `payslips`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`salary_rule_id`) REFERENCES `salary_rules`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_payslip_lines_category" CHECK("category" IN ('BASIC', 'ALLOWANCE', 'GROSS', 'DEDUCTION', 'CONTRIBUTION', 'NET')),
	CONSTRAINT "ck_payslip_lines_computation" CHECK("computation_type_snapshot" IN ('FIXED', 'PERCENTAGE', 'FORMULA'))
);
--> statement-breakpoint
CREATE INDEX `ix_payslip_lines_payslip_sequence` ON `payslip_lines` (`payslip_id`,`sequence`);--> statement-breakpoint
CREATE INDEX `ix_payslip_lines_rule` ON `payslip_lines` (`salary_rule_id`);--> statement-breakpoint
CREATE TABLE `payslips` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`reference` text NOT NULL,
	`employee_id` text NOT NULL,
	`payrun_id` text,
	`contract_id` text,
	`salary_structure_id` text,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`working_days_x100` integer DEFAULT 0 NOT NULL,
	`worked_days_x100` integer DEFAULT 0 NOT NULL,
	`leave_days_x100` integer DEFAULT 0 NOT NULL,
	`unpaid_leave_days_x100` integer DEFAULT 0 NOT NULL,
	`overtime_hours_x100` integer DEFAULT 0 NOT NULL,
	`basic_salary_paise` integer DEFAULT 0 NOT NULL,
	`gross_salary_paise` integer DEFAULT 0 NOT NULL,
	`total_allowances_paise` integer DEFAULT 0 NOT NULL,
	`total_deductions_paise` integer DEFAULT 0 NOT NULL,
	`net_salary_paise` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`calculation_snapshot` text,
	`warnings` text,
	`validated_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`payrun_id`) REFERENCES `payruns`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`contract_id`) REFERENCES `contracts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`salary_structure_id`) REFERENCES `salary_structures`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "ck_payslips_status" CHECK("status" IN ('DRAFT', 'COMPUTED', 'VALIDATED', 'PAID', 'CANCELLED')),
	CONSTRAINT "ck_payslips_period_start" CHECK("period_start" IS NULL OR date("period_start") IS "period_start"),
	CONSTRAINT "ck_payslips_period_end" CHECK("period_end" IS NULL OR date("period_end") IS "period_end"),
	CONSTRAINT "ck_payslips_period_order" CHECK("period_end" IS NULL OR "period_end" >= "period_start")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payslips_employee_period_live` ON `payslips` (`employee_id`,`period_start`,`period_end`) WHERE "status" <> 'CANCELLED';--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payslips_org_reference` ON `payslips` (`organization_id`,`reference`);--> statement-breakpoint
CREATE INDEX `ix_payslips_employee_period` ON `payslips` (`employee_id`,`period_start`);--> statement-breakpoint
CREATE INDEX `ix_payslips_payrun` ON `payslips` (`payrun_id`);--> statement-breakpoint
CREATE INDEX `ix_payslips_org_period` ON `payslips` (`organization_id`,`period_start`,`period_end`);--> statement-breakpoint
CREATE INDEX `ix_payslips_org_status` ON `payslips` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `ix_payslips_contract` ON `payslips` (`contract_id`);--> statement-breakpoint
CREATE INDEX `ix_payslips_structure` ON `payslips` (`salary_structure_id`);--> statement-breakpoint
CREATE TABLE `salary_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`salary_structure_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`category` text NOT NULL,
	`sequence` integer NOT NULL,
	`computation_type` text NOT NULL,
	`amount_paise` integer,
	`percentage_milli` integer,
	`percentage_base` text,
	`formula` text,
	`active` integer DEFAULT true NOT NULL,
	`description` text,
	`taxable` integer DEFAULT true NOT NULL,
	`contributes_to_gross` integer DEFAULT true NOT NULL,
	`contributes_to_net` integer DEFAULT true NOT NULL,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`archived_by` text,
	`archive_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`salary_structure_id`) REFERENCES `salary_structures`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`archived_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_salary_rules_sequence" CHECK("sequence" IS NULL OR "sequence" >= 0),
	CONSTRAINT "ck_salary_rules_category" CHECK("category" IN ('BASIC', 'ALLOWANCE', 'GROSS', 'DEDUCTION', 'CONTRIBUTION', 'NET')),
	CONSTRAINT "ck_salary_rules_computation" CHECK("computation_type" IN ('FIXED', 'PERCENTAGE', 'FORMULA'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_salary_rules_structure_code` ON `salary_rules` (`salary_structure_id`,`code`);--> statement-breakpoint
CREATE INDEX `ix_salary_rules_structure_sequence` ON `salary_rules` (`salary_structure_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `salary_structures` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`description` text,
	`currency` text DEFAULT 'INR' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`is_archived` integer DEFAULT false NOT NULL,
	`archived_at` integer,
	`archived_by` text,
	`archive_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`archived_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_salary_structures_org_code` ON `salary_structures` (`organization_id`,`code`);--> statement-breakpoint
CREATE TABLE `candidates` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`job_id` text,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`phone` text,
	`status` text DEFAULT 'APPLIED' NOT NULL,
	`experience_years` integer,
	`resume_url` text,
	`rating` integer,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`job_id`) REFERENCES `recruitment_jobs`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ck_candidates_status" CHECK("status" IN ('APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED')),
	CONSTRAINT "ck_candidates_experience" CHECK("experience_years" IS NULL OR "experience_years" >= 0),
	CONSTRAINT "ck_candidates_rating" CHECK("rating" IS NULL OR "rating" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE INDEX `ix_candidates_org_status` ON `candidates` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `ix_candidates_job` ON `candidates` (`job_id`);--> statement-breakpoint
CREATE TABLE `employee_documents` (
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
	CONSTRAINT "ck_employee_documents_type" CHECK("document_type" IN ('ID_PROOF', 'CONTRACT', 'TAX_FORM', 'RESUME', 'CERTIFICATE')),
	CONSTRAINT "ck_employee_documents_status" CHECK("status" IN ('VERIFIED', 'PENDING_REVIEW', 'EXPIRED')),
	CONSTRAINT "ck_employee_documents_size" CHECK("file_size_bytes" IS NULL OR "file_size_bytes" >= 0),
	CONSTRAINT "ck_employee_documents_expiry" CHECK("expiry_date" IS NULL OR date("expiry_date") IS "expiry_date")
);
--> statement-breakpoint
CREATE INDEX `ix_employee_documents_org_employee` ON `employee_documents` (`organization_id`,`employee_id`);--> statement-breakpoint
CREATE INDEX `ix_employee_documents_employee` ON `employee_documents` (`employee_id`);--> statement-breakpoint
CREATE TABLE `mail` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`recipient_user_id` text NOT NULL,
	`sender_name` text NOT NULL,
	`category` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`related_entity_type` text,
	`related_entity_id` text,
	`read_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`recipient_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `ix_mail_recipient_created` ON `mail` (`recipient_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ix_mail_org_category` ON `mail` (`organization_id`,`category`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`notification_type` text DEFAULT 'ALERT' NOT NULL,
	`link_url` text,
	`is_read` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "ck_notifications_type" CHECK("notification_type" IN ('ALERT', 'LEAVE', 'PAYROLL', 'TASK'))
);
--> statement-breakpoint
CREATE INDEX `ix_notifications_user_read` ON `notifications` (`user_id`,`is_read`,`created_at`);--> statement-breakpoint
CREATE INDEX `ix_notifications_org` ON `notifications` (`organization_id`);--> statement-breakpoint
CREATE TABLE `onboarding_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`employee_id` text NOT NULL,
	`title` text NOT NULL,
	`category` text DEFAULT 'HR' NOT NULL,
	`due_date` text,
	`is_completed` integer DEFAULT false NOT NULL,
	`completed_at` integer,
	`assigned_to` text,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "ck_onboarding_tasks_category" CHECK("category" IN ('HR', 'IT', 'DOCUMENTATION', 'TRAINING')),
	CONSTRAINT "ck_onboarding_tasks_due" CHECK("due_date" IS NULL OR date("due_date") IS "due_date")
);
--> statement-breakpoint
CREATE INDEX `ix_onboarding_tasks_org_employee` ON `onboarding_tasks` (`organization_id`,`employee_id`);--> statement-breakpoint
CREATE INDEX `ix_onboarding_tasks_employee` ON `onboarding_tasks` (`employee_id`);--> statement-breakpoint
CREATE TABLE `recruitment_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`title` text NOT NULL,
	`department` text NOT NULL,
	`openings` integer DEFAULT 1 NOT NULL,
	`employment_type` text DEFAULT 'FULL_TIME' NOT NULL,
	`location` text,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`description` text,
	`requirements` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "ck_recruitment_jobs_openings" CHECK("openings" IS NULL OR "openings" >= 0),
	CONSTRAINT "ck_recruitment_jobs_employment_type" CHECK("employment_type" IN ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN')),
	CONSTRAINT "ck_recruitment_jobs_status" CHECK("status" IN ('OPEN', 'ON_HOLD', 'CLOSED'))
);
--> statement-breakpoint
CREATE INDEX `ix_recruitment_jobs_org_status` ON `recruitment_jobs` (`organization_id`,`status`);