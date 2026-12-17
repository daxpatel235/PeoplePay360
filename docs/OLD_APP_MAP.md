<!--
Map of the old Python + Next.js app, so nobody has to re-read the old code while porting.
Rules, roles, data model, payroll engine, flows, routes, pages, lessons, and every bug found while porting.
-->
# Map of the old app (reference for the port)

The old app lives at `c:\Users\patel\Desktop\PeoplePay360`. It is Python FastAPI + Next.js, with ~15.8k lines of backend code, 5.3k lines of tests (315 passing) and 16.4k lines of frontend.
This file was scanned once on 14 Dec 2026 so that later sessions **don't have to re-read the old code**.
When porting a module, open only the specific old file named below.

Paths below are relative to `PeoplePay360\backend\app\` unless they start with `src/`.

---

## 1. Core rules (apply everywhere)

- **Multi-tenant.** Every root table has `organization_id`. Every query MUST filter by the caller's organization. Child rows (salary_rules, payslip_lines, schedule days) are scoped through their parent.
- **Nothing is hard-deleted.** "Delete" means archive.
  - Archivable tables have `is_archived`, `archived_at`, `archived_by`, `archive_reason`.
  - Lists hide archived rows by default; `include_archived` shows them; get-by-id always works.
  - Archive status is separate from the business `status`.
- **IDs:** UUIDs. **Timestamps:** `created_at`, `updated_at` (UTC). **Timezone:** default `Asia/Kolkata`; "today" is computed in local time (`core/clock.py`).
- **API envelope:** success `{"data": ...}`; error `{"error": {"code", "message", "details?"}}` (`core/exceptions.py`, `core/http.py`).
- **Auth (old):** JWT bearer in `sessionStorage`. In the new app this becomes HttpOnly session cookies.
  - Login is by email + password, and emails are unique across the whole platform.
  - Login is rate-limited (`core/rate_limit.py`).
- **Audit log:** append-only `audit_logs` (`services/audit_service.py`).
- **Money (old):** Decimal with 2 places, rounded **half-up**. Percentages have 3 decimal places. **New app:** integer paise, rates in thousandths of a percent or as an exact rational; round half-up only at line level.

## 2. Roles and permissions (`core/permissions.py`, `models/enums.py`)

Roles: `ADMIN`, `HR_MANAGER`, `HR_PAYROLL_MANAGER`, `HR_PAYROLL_USER`, `USER`. There is no EMPLOYEE role.

- **SELF_SERVICE baseline** (every logged-in user):
  - `own:profile:read/update`, `own:attendance:read/create`, `own:timeoff:read/create`, `own:payslip:read`, `own:mail:read`
  - plus the dotted aliases `profile.read.self`, `profile.update.self`, `attendance.read.self`, `leave.create.self`, `leave.read.self`, `payslip.read.self`
- **SHARED_READ** (both managers): `employee:read`, `employees.read`, `attendance:read`, `timeoff:read`, `salary_structure:read`, `salary_rule:read`, `payrun:read`, `payslip:read`, `payslip.read`, `payment:read`, `dashboard:read`, `report:read`, `payroll.read`, `hr_reports.read`, `payroll_reports.read`
- **HR_MANAGER = PEOPLE writes:**
  - `employee:*`, `contract:*`, `schedule:*`
  - `attendance:create/update/delete` + `attendance.manage`
  - `timeoff:create/update/delete/approve` + `leave.manage`
  - `recruitment.manage`, `onboarding.manage`
  - The `employees.*` aliases
- **HR_PAYROLL_MANAGER = MONEY writes:**
  - `salary_structure:*` + `salary_structure.manage`, `salary_rule:*` + `salary_components.manage`
  - `payrun:create/update/delete/compute/validate/pay`
  - `payroll.calculate/process/approve/finalize/adjust`
  - `payslip:create/update/delete` + `payslip.generate`
  - `payment:update`, `payroll:simulate`
- **ADMIN** has every permission. Admin-only: `user:manage`, `role:manage`, `system:admin`, `audit:read`, `admin.manage`, `users.manage`, `roles.manage`, `permissions.manage`, `system_settings.manage`, `audit_logs.read`.
- **Invariants (asserted in code; keep them as tests):**
  - People writes and money writes never overlap.
  - Only HR_MANAGER (and Admin) approve time off.
  - No admin-only permission is held by any manager.
- **Simplification for the new app:** use ONE naming style (`domain:action`) and drop the duplicate dotted aliases.

## 3. Data model (old SQLAlchemy → new Drizzle)

Mixins: **U** = UUID id · **T** = timestamps · **O** = organization_id · **A** = archivable.

| Table | Mixins | Columns (besides mixins) | Constraints |
|---|---|---|---|
| organizations | U T | name(200), slug(80, unique), is_active | |
| users | U T O | email(255, globally unique), hashed_password, full_name(200), is_active, last_login_at, managed_by_id→users (leave approval routing) | |
| roles / permissions | U T | name(50, unique) / code(100, unique), description | join tables user_roles, role_permissions |
| audit_logs | U O | user_id, actor_name, action(100), entity_type, entity_id(64), old_values JSON, new_values JSON, ip_address, note, created_at | idx (entity_type, entity_id), created_at |
| departments | U T O | name(100), code(30), description, manager_name, is_active | uq(org, name) |
| designations | U T O | title(120), department(100), level(default "Mid-Level"), description, is_active | uq(org, title) |
| locations | U T O | name, address, city, state, country(default India), postal_code, is_headquarters | uq(org, name) |
| working_schedules | U T O A | name(150), code(50), schedule_type(FIXED/FLEXIBLE/SHIFT_BASED/REMOTE), timezone, weekly_hours (derived from days, never from input), active, description | uq(org, code) |
| working_schedule_days | U T | working_schedule_id (cascade), weekday 0=Mon..6=Sun, is_working_day, start_time, end_time, break_minutes≥0 | uq(schedule, weekday) |
| employees | U T O A | employee_code(30), first_name, last_name, email, phone, date_of_birth, gender, hire_date, termination_date, department(100, text, not FK), job_position(150), employee_type(FULL_TIME/PART_TIME/CONTRACT/INTERN), status(ACTIVE/INACTIVE/ON_LEAVE/TERMINATED), manager_id→employees, address, city, state, country, postal_code, bank_name, bank_account_number, bank_account_holder, bank_identifier (IFSC), tax_identifier (PAN), avatar_url, working_schedule_id, user_id→users (unique) | uq(org, code), uq(org, email), idx(department, status). `has_bank_details` = account number AND IFSC |
| contracts | U T O A | employee_id, contract_number(50), start_date, end_date (null = open-ended), wage≥0, wage_type(MONTHLY/ANNUAL/HOURLY/DAILY), department, job_position, employment_type, salary_structure_id, working_schedule_id, status(DRAFT/ACTIVE/EXPIRED/TERMINATED/CANCELLED), terms | uq(org, number), idx(employee, start, end) |
| attendance | U T O A | employee_id, date, check_in, check_out, worked_hours, expected_hours, overtime_hours, status(PRESENT/LATE/ABSENT/HALF_DAY/OVERTIME/MISSING_CHECKOUT/CORRECTED), correction_reason, corrected_by, corrected_at | **unique (employee, date) only where not archived** |
| time_off_types | U T O A | name, code(40), unit(DAYS/HOURS), requires_allocation, requires_approval, payroll_integration, is_paid, allow_negative_balance, active, description | uq(org, code) |
| time_off_allocations | U T | employee_id, time_off_type_id, allocated_amount≥0, taken_amount, validity_start, validity_end, status(DRAFT/CONFIRMED/EXPIRED/CANCELLED), approved_by/at, notes. `remaining` is derived, never stored | |
| time_off_requests | U T | employee_id, time_off_type_id (RESTRICT), allocation_id, start_date, end_date (≥ start), duration (computed from the schedule, never from the client), reason, status(DRAFT/SUBMITTED/APPROVED/REFUSED/CANCELLED), approved_by/at, rejection_reason | |
| salary_structures | U T O A | name, code(50), description, currency(INR), active | uq(org, code) |
| salary_rules | U T A | salary_structure_id, name, code(50), category(BASIC/ALLOWANCE/GROSS/DEDUCTION/CONTRIBUTION/NET), sequence≥0, computation_type(FIXED/PERCENTAGE/FORMULA), amount, percentage(7,3), percentage_base (variable name), formula, active, description, taxable, contributes_to_gross, contributes_to_net | uq(structure, code). A rule code may not equal a RESERVED variable |
| payruns | U T O | name, reference(50), salary_structure_id (RESTRICT), period_start, period_end (≥ start), status, employee_count, total_gross, total_deductions, total_net, created_by, computed_at, validated_at/by, paid_at/by, warnings JSON | uq(org, reference) |
| payslips | U T O | reference(60), employee_id (RESTRICT), payrun_id (cascade), contract_id, salary_structure_id, period_start/end, working_days, worked_days, leave_days, unpaid_leave_days, overtime_hours, basic_salary, gross_salary, total_allowances, total_deductions, net_salary, status(DRAFT/COMPUTED/VALIDATED/PAID/CANCELLED), **calculation_snapshot JSON (immutable)**, warnings JSON, validated_at | **uq(employee, period_start, period_end)**, uq(org, reference) |
| payslip_lines | U T | payslip_id, salary_rule_id (SET NULL), rule_name_snapshot, rule_code_snapshot, category, sequence, base_amount, percentage, amount, computation_type_snapshot, formula_snapshot, explanation | |
| payments | U T | payslip_id, employee_id, amount, payment_date, payment_method(BANK_TRANSFER/CHEQUE/CASH/OTHER), transaction_reference, status(PENDING/PROCESSING/PAID/FAILED), notes | |
| email_delivery_logs | U T | payslip_id, recipient, subject, status, mode, error, sent_at | |
| employee_documents | U T O | employee_id, document_type (ID_PROOF/CONTRACT/TAX_FORM/RESUME/CERTIFICATE), document_name, file_url, file_size_bytes, status (VERIFIED/PENDING_REVIEW/EXPIRED), expiry_date, notes | |
| mail (in-app inbox) | U T O | recipient_user_id, sender_name, category, subject, body, related_entity_type/id, read_at | |
| notifications | U T O | user_id, title, message, notification_type (ALERT/LEAVE/PAYROLL/TASK), link_url, is_read | |
| onboarding_tasks | U T O | employee_id, title, category (HR/IT/DOCUMENTATION/TRAINING), due_date, is_completed, completed_at, assigned_to, notes | |
| recruitment_jobs | U T O | title, department, openings, employment_type, location, status (OPEN…), description, requirements | |
| candidates | U T O | job_id, full_name, email, phone, status (APPLIED/SCREENING/INTERVIEW/OFFER/HIRED/REJECTED), experience_years, resume_url, rating 1-5, notes | |

Payrun status enum also contains the legacy values CALCULATING/UNDER_REVIEW/APPROVED/FINALIZED. The lifecycle actually used is the one in §5.

## 4. Payroll engine (port into `packages/payroll`). The heart of the product.

Old files: `engines/payroll.py`, `engines/formula.py`, `engines/context.py`, `engines/validation.py`.

### 4.1 Context (`engines/context.py`)
- **Schedule:** the contract's schedule wins, then the employee's, else none. `working_days_in_period(schedule, a, b)` is in `services/schedule_service.py`.
- **working_days** = schedule working days in the payroll period.
- **Employment window** = from max(period_start, earliest start of covering contracts, hire_date) to min(period_end, latest end of covering contracts, termination_date).
  - Covering contracts come from `contract_resolver.candidates_for_period`. A mid-month renewal counts as employed for the whole month.
  - **employed_days** = working days in the window (0 if the window is empty).
- **Attendance** (non-archived records in the period):
  - Every record adds its worked_hours and overtime_hours.
  - Present/absent days by status:
    - ABSENT → absent +1
    - HALF_DAY → present +0.5, absent +0.5
    - MISSING_CHECKOUT → present +1, missing-checkout count +1
    - anything else → present +1
  - A record with a check-in but no check-out also counts as missing checkout.
- **Leave** (APPROVED requests overlapping the period), measured in working days:
  - Only the part inside the period counts.
  - HOURS unit → in-period working days.
  - Otherwise → `duration × in_period_days / full_days`, rounded to 0.01.
  - Split into paid/unpaid by `type.is_paid`, plus a per-type-code total.
- **worked_days:**
  - = employed_days − unpaid leave days.
  - If any attendance exists: = min(employed − unpaid, present + total leave).
  - Never below 0.
- **monthly_wage:**
  - MONTHLY = wage
  - ANNUAL = wage / 12
  - DAILY = wage × working_days (22 if 0)
  - HOURLY = wage × weekly_hours (40 if none) × 52 / 12
- **attendance_ratio** = min(worked / working, 1), rounded to 4 decimal places; 1 if working ≤ 0.
- **Warnings:**
  - NO_ATTENDANCE_RECORDS (full attendance assumed)
  - MISSING_CHECKOUT
  - PARTIAL_PERIOD (prorated)
  - NO_WORKING_DAYS
  - MISSING_BANK_DETAILS
- **Variables available to formulas:** contract_wage, monthly_wage, working_days, worked_days, attendance_hours, overtime_hours, present_days, absent_days, leave_days, paid_leave_days, unpaid_leave_days, attendance_ratio, total_deductions, gross, basic, net, plus each earlier rule's code in lowercase.
  - Built-in names are never overwritten by rule outputs.
  - RESERVED (a rule code can't use them): every built-in except basic/gross/net.

### 4.2 Engine (`engines/payroll.py`)
- Take the active rules in `sequence` order; error if there are none.
- Seed **every** rule code in the structure (inactive ones too) to 0, so formulas that mention a deactivated rule still work.
- For each rule:
  - **FIXED:** `amount` (error if missing).
  - **PERCENTAGE:** `variables[percentage_base or "basic"] × pct / 100`. Error if the base is unknown, listing the available names.
  - **FORMULA:** safe evaluator.
  - Round the amount half-up to 0.01.
  - A **DEDUCTION/CONTRIBUTION below 0 → 0**, with warning NEGATIVE_DEDUCTION_CLAMPED.
  - Store `computed[code] = amount`.
  - Update the running totals:
    - BASIC → basic
    - ALLOWANCE → allowances +=
    - GROSS → running_gross = amount
    - DEDUCTION/CONTRIBUTION → deductions +=
    - NET → net
  - BASIC/ALLOWANCE with `contributes_to_gross` (and not a GROSS line) also add to running_gross, and update `gross`.
  - The variables `gross` and `total_deductions` are refreshed before each rule.
- **Gross** = the last GROSS line, else running_gross. **Net** = the last NET line, else gross − deductions.
- **Result warnings:** NEGATIVE_NET_SALARY, ZERO_GROSS_SALARY.
- **Every line keeps:** rule_id, code, name, category, sequence, computation_type, base_amount, percentage, formula, amount, and an explanation text (e.g. `"12% of basic (30000.00) = 3600.00."`).
- **Snapshot stored on the payslip:** lines + totals + context summary (employee, contract, period, days, attendance, leave by type) + warnings.

### 4.3 Formula language (`engines/formula.py`)
The input is untrusted. Write a hand-made tokenizer and parser (no `eval`, no `new Function`).
- **Grammar:** Python-like expressions:
  - numbers, names
  - `+ - * / // % **`, unary `- + not`
  - comparisons `== != < <= > >=`, which can be chained
  - `and`, `or`
  - `a if cond else b`
  - calls to `min`, `max`, `abs`, `round(x, digits)`
- **Booleans** count as 1/0. `round` rounds **half-up** with digits between -6 and 6.
- **Limits:**
  - length ≤ 500
  - exponent |b| ≤ 100
  - division by zero → error
  - unknown variable → error listing the available names
  - unknown function → error listing the allowed ones
  - no keyword arguments, no attributes or subscripts
- Has both `validate_formula` (syntax only) and `evaluate_formula`.
- **Exact decimals:** use a decimal library (e.g. `decimal.js` or `big.js`) or an exact fraction type inside the evaluator. Convert to integer paise only at line output.

### 4.4 Payrun validation (`engines/validation.py`)
Each check has a code, severity (INFO/WARNING/ERROR/BLOCKER), title, message, entity_type/id and a resolution_hint. `can_validate` = no ERROR or BLOCKER.
- **NO_PAYSLIPS** (BLOCKER)
- **Per payslip:**
  - NEGATIVE_NET_SALARY (BLOCKER)
  - ZERO_GROSS_SALARY (ERROR)
  - MISSING_BANK_DETAILS (BLOCKER)
  - the other calculation warnings → WARNING
  - CONCURRENT_CONTRACTS (ERROR) if overlapping contracts exist
- **DUPLICATE_EMPLOYEE_IN_PAYRUN** (BLOCKER)
- **OVERLAPPING_FINALIZED_PAYSLIP** (BLOCKER): another VALIDATED/PAID payslip overlaps this one's period.

## 5. Key business flows (services)

- **Payrun lifecycle** (`services/payrun_service.py`):
  - create → DRAFT. Eligibility comes from `services/eligibility_service.py` and `GET /payruns/eligibility`.
  - compute → COMPUTED. Can't compute a VALIDATED, PAID or CANCELLED payrun. Recomputing cancels the old DRAFT/COMPUTED payslips.
  - validate (report) / finalize → VALIDATED. Only from COMPUTED. Payslips become VALIDATED.
  - mark_paid → PAID. Only from VALIDATED. Creates payments; payslips become PAID.
  - cancel. Not allowed from VALIDATED or PAID.
  - Payslip generation, explanation and duplicate detection are in `services/payslip_service.py`.
- **Contract resolver** (`services/contract_resolver.py`): finds the contract that applies to an employee in a period, the candidates, and detects overlaps.
- **Contract service:** create/update, activate, terminate, cancel, duplicate, archive/restore.
- **Attendance** (`services/attendance_service.py`):
  - Self check-in/check-out "today" in local time; a second check-in on the same day is rejected.
  - Status rule:
    - worked > expected → OVERTIME
    - worked ≤ 50% of expected → HALF_DAY
    - otherwise PRESENT (OVERTIME on a non-working day if worked > 0)
  - HR corrections keep a reason, who and when. The status is then re-derived from the corrected hours, or set explicitly by HR (CORRECTED is only a label; payroll counts it as present).
- **Working schedules** (`services/schedule_service.py`):
  - Day hours = end − start − break. Weekly hours are derived from the days.
  - Also: `is_working_day`, `expected_hours_for_date`.
- **Time off** (`services/timeoff_service.py`, `services/timeoff_admin_service.py`):
  - Duration is computed from the schedule, and the allocation balance is checked unless `allow_negative_balance`.
  - **Approvers:** an org-wide approver (Admin, or HR Manager with leave.manage) can decide any request; otherwise the requester's `users.managed_by_id` manager decides.
  - A pending request can always be cancelled. An approved one can be cancelled until it starts, which returns the days to the allocation.
  - Approval/refusal sends inbox mail (`services/mail_service.py`).
- **Payments** (`services/payment_service.py`): list/update, plus a CSV template, and a CSV import to mark bank payments.
- **Payslip documents** (`services/payslip_document_service.py`):
  - PDF (reportlab), a ZIP of a payrun's PDFs, CSV export.
  - CSV-injection-safe cells, safe filenames.
- **Documents/uploads** (`services/document_storage.py`):
  - Extension and size checks, a random storage key, path-traversal-safe resolve.
- **Analytics:** dashboard, reports, by_department, payroll_trend. Anomalies: scan a payrun or a period. **Simulator:** a payroll what-if that never writes anything.
- **Organization:** `organization_service.register` creates the org + its founding user. In the new app this is replaced by the one-time setup wizard.
- **Seed** (`seed/__main__.py`, 1061 lines): a demo company with 22 employees, 4 payruns and 84 payslips. Demo users, all with password `Password123!`:
  - admin@peoplepay360.com (Admin)
  - hr.manager@peoplepay360.com
  - payroll.manager@peoplepay360.com
  - user@peoplepay360.com
  - payroll.user@peoplepay360.com

## 6. API routes (old prefix `/api/v1`)

| Area | Routes |
|---|---|
| **auth** | POST /auth/register · POST /auth/login · GET /auth/me · POST /auth/logout |
| **me** (self-service) | GET/PATCH /me/employee · GET /me/manager · GET /me/payroll-history · GET /me/overview · GET /me/time-off-types · GET/POST /me/time-off · POST /me/time-off/{id}/cancel · GET /me/attendance · POST /me/attendance/check-in · POST /me/attendance/check-out · GET /me/mail · GET /me/mail/unread-count · POST /me/mail/{id}/read |
| **employees** | GET/POST /employees · GET/PATCH /employees/{id} · POST …/archive, …/restore, …/terminate, …/reactivate, …/status · GET …/overview, …/payroll-history |
| **contracts** | GET/POST · GET/PATCH /{id} · POST /{id}/archive, restore, activate, terminate, cancel, duplicate |
| **working-schedules** | GET/POST · GET/PATCH /{id} · POST /{id}/archive, restore, active, duplicate |
| **attendance** | GET/POST · GET/PATCH /{id} · POST /{id}/archive, restore |
| **time-off** | GET /pending · POST /{id}/approve · POST /{id}/refuse · types: GET/POST /types, PATCH /types/{id}, POST …/archive, restore, active · allocations: GET/POST /allocations, PATCH /allocations/{id}, POST …/cancel, reinstate |
| **salary-structures** | GET/POST · GET/PATCH /{id} · POST /{id}/archive, restore, active, duplicate · rules: GET/POST /{id}/rules, PATCH /{id}/rules/{rid}, PUT /{id}/rules/order, POST /{id}/rules/{rid}/archive, restore, active, duplicate |
| **payruns** | GET /eligibility · GET/POST · GET /{id} · GET /{id}/payslips · GET /{id}/payslips.zip · POST /{id}/compute · POST /{id}/cancel · GET /{id}/validate (report) · POST /{id}/validate (finalize) · POST /{id}/mark-paid |
| **payslips / payments** | GET /payslips · GET /payslips/export.csv · GET /payslips/{id} · GET /payslips/{id}/pdf · GET /payments · GET /payments/template.csv · POST /payments/import-csv · PATCH /payments/{id} |
| **payroll** | GET /payroll/payslips/{id}/calculation · POST /payroll/simulate · GET /payroll/anomalies |
| **documents** | GET/POST /documents · POST /documents/upload · GET /documents/{id}/file · PATCH /documents/{id} |
| **organization** | GET /organization/profile · GET/POST /organization/departments, /designations, /locations |
| **notifications** | GET · GET /unread-count · PATCH /mark-all-read · PATCH /{id}/read |
| **onboarding** | GET/POST /onboarding/checklist · PATCH /checklist/{id}/toggle · GET /new-joiners |
| **recruitment** | GET/POST /jobs · GET/POST /candidates · PATCH /candidates/{id} |
| **analytics / audit** | GET /analytics/dashboard · GET /analytics/reports · GET /audit-logs (Admin) |
| **system** | GET /health (outside /api/v1) |

## 7. Frontend (old `src/`)

- **Workspaces** (each has a layout, a sidebar nav in `src/lib/nav/*-nav.ts`, and a dashboard):
  - `/admin/…`: dashboard, people/{employees, employees/detail, contracts, working-schedules}, hr/{attendance, leave, onboarding, recruitment}, payroll/{payruns, payslips, salary-structures, salary-rules}, organization/{departments, designations, locations}, access/audit, reports, settings
  - `/hr/…`: dashboard, employees(+detail), contracts, working-schedules, attendance, leave, documents, onboarding, recruitment, organization, reports, settings
  - `/hr-payroll/…`: dashboard, employees(+detail), payruns, payslips, payments, salary-structures, salary-rules, reports, settings
  - `/user/…`: dashboard, profile, attendance, leave, payslips, salary, documents, inbox, notifications, settings
  - Also `/login`, `/signup`, `/forbidden`.
- **Shared views** (`src/components/views/`): AttendanceView, AuditLogsView, ContractsView, DocumentsView, EmployeeDetailView, EmployeesView, ImportPaymentsModal, MyAttendanceView, MyMailView, MyPayrollView, MyProfileView, MyTimeOffView, OnboardingView, OrganizationView, PaymentsView, PayrunsView, PayslipsView, RecruitmentView, ReportsView, SalaryRulesView, SalaryStructuresView, SettingsView, TimeOffView, UploadDocumentModal, UserNotificationsView, WorkingSchedulesView.
- **Other UI:** `src/components/{ui (shadcn/Base UI), layout (layouts, CommandPalette Ctrl+K), erp, payroll, contracts, brand}`, `src/context/` (AuthContext, EmployeeAddDrawerContext), `src/lib/` (api.ts, role-routing.ts, workspace-paths.ts, nav/).
- **UI libraries:** React 19, Tailwind 4, shadcn + @base-ui/react, lucide-react, framer-motion, sonner, next-themes, react-hook-form + zod 4, Inter font (@fontsource-variable).

## 8. Hard-won lessons (bugs already fixed in the old app; don't reintroduce them)
- A negative deduction is clamped to 0 and flagged, not `abs()`'d.
- Half-up rounding everywhere, including the formula `round()`.
- Leave counted in hours must not be added to a total in days. Leave that crosses the period boundary is split by **working** days.
- Mid-month joiners/leavers are prorated by the employment window. Renewals mid-month don't create a gap.
- Archived attendance never counts toward pay. Attendance uniqueness only applies to non-archived rows.
- A rule code can't shadow a built-in variable.
- Formula exponents are bounded, and overflow becomes a clean error, not a 500.
- Payslip lines snapshot the rule name, code and formula, so editing a rule never rewrites history.
- Payslips are unique per (employee, period).

## 9. Found while porting the payroll engine (16 Dec 2026)

Golden tests (`packages/payroll/golden/`) ran the old engine on 500 generated payslips and 4,000 formulas. The new engine matches all of them to the paisa. The old code was read line by line on the way. Decisions: [ADR 0009](adr/0009-payroll-engine-port.md).

### 9.1 Kept as they are, so pay is the same ❓ (ask the owner before changing)
Each one changes pay amounts, so it stays until the owner decides. Every one is marked in the code.
1. **CONTRIBUTION lines lower the net**, exactly like deductions. An employer contribution (for example employer PF) normally does not come out of the employee's pay. The rule flags `contributes_to_net` and `taxable` exist but the engine never reads them.
2. **Hour-based leave counts whole days.** A `HOURS` leave type (for example a 2-hour permission) counts each working day it touches as a full leave day, whatever the hours. An unpaid 2-hour permission deducts a full day's pay.
3. **`payroll_integration` on a leave type is ignored.** Every approved leave affects payroll, even when this flag is off.
4. **`CONCURRENT_CONTRACTS` looks at all of history.** Two ACTIVE contracts that overlapped years ago still block every later payrun.
5. **`total_allowances` includes allowances that don't add to gross**, so allowances + basic can differ from gross.
6. **A schedule with no working days**: day counts fall back to Mon–Fri, but expected hours on those days are 0.

### 9.2 Fixed in the new engine (no amount the old app actually paid changes)
1. `and`/`or` evaluated both sides first, so a guarded `x != 0 and 100 / x > 1` failed with "Division by zero". They now short-circuit.
2. A formula starting with a space, or split over lines, was a syntax error ("unexpected indent"). Whitespace is now accepted anywhere.
3. The save-time check let `foo(1)`, `max()`, `None` and strings through. They then failed in the middle of a payrun. They are now refused when the rule is saved.
4. A formula that reached Infinity (`0 ** -1`, `1e400`) crashed the payrun with a 500. Infinity still flows through a formula exactly as in Python (`1 / (0 ** -1)` is 0), but an infinite line amount is now a clean `FORMULA_ERROR`.
5. `set_rule_active(True)` could switch on an *archived* rule, and the engine then applied it. Archived rules never run now. The API must also refuse that toggle.
6. Explanations printed the stored rate (`"40.000% of basic"`). They now print `"40% of basic"`.
7. Payslip regeneration reused a CANCELLED payslip from *another* payrun and moved it, so it disappeared from that payrun's history. The new schema's unique index ignores cancelled payslips, so a fresh one is created (handled in the payrun service).
8. Rules with the same sequence ran in database order. They now keep the order they are given in, and the API loads them sorted by sequence, then creation time.

### 9.4 Found while porting auth and permissions (step 4)
1. The matrix's own comment says the payroll manager must read contracts to explain a payslip, but `contract:read` (and `schedule:read`) were never granted, so those routes returned 403. Both are now in the shared read set (read-only; the invariants still hold).
2. Passwords went through bcrypt, which ignores everything after the 72nd byte. Argon2id uses the whole password.
3. JWTs couldn't be revoked: "logout" only wrote an audit row, and a stolen token stayed valid for 8 hours. Sessions are now server-side and revocable per device.
4. Organization settings (departments, designations, locations) were guarded by `employee:create`. They now have `organization:read` / `organization:manage`.

### 9.3 Python `decimal` behaviour the port reproduces on purpose
- 28 significant digits, half-even on every operation. Bare `quantize()` is half-even (wage ÷ 12, leave split, attendance ratio, day hours). Only line amounts and `round()` are half-up.
- `//` truncates toward zero and `%` takes the sign of the dividend (`-7 // 2 = -3`, `-7 % 3 = -1`), unlike Python ints.
- Unary minus and `abs()` round to 28 digits. Unary plus doesn't.
- `0 ** 0` is an error. `0 ** -n` is Infinity. `min(x)` with one value works.
- Float literals go through a binary double first (`Decimal(str(float))`). Integer literals are exact.

### 9.5 Found while porting the modules (step 5)
**Organization** (`routers/organization.py`)
1. Departments, designations and locations could only be created: no edit, no rename, no deactivate. All three now have edit and active/inactive (nothing is deleted). Locations gained an `is_active` column (migration 0002).
2. Duplicate names were only caught by the database's case-sensitive unique index, which returned a generic 409 ("conflicts with existing data") that named no field, and "Sales" next to "sales" got through. They are now checked first, ignoring case and spaces, with a 409 naming the field. Department codes are checked too (the old index only covered the name).
3. A designation's department was free text, so a typo made a department that doesn't exist. It must now name an existing, active department of the same company and is stored in that department's spelling.
4. Employees reference departments and designations by name, so renaming one would have orphaned everyone in it. A rename now moves current (non-archived) employees and the department's designations to the new name in the same transaction. Contracts keep the name they were signed with.
5. Employee counts were grouped case-sensitively, so "Sales" and "sales" showed as two departments' worth of people. Counts are now case-insensitive.
6. Any number of locations could be the headquarters. Marking one moves the flag; the headquarters can't be deactivated, and an inactive location can't become it.
7. Lists returned every row in one array. They are now paged, searchable (with `%` and `_` matched literally) and filterable by active.

**Employees** (`routers/employees.py`, `services/employee_service.py`)
1. Terminating someone whose ACTIVE contract starts *after* the termination date set that contract's end date before its start date. The database check refused it and the request failed. Such contracts, and DRAFT ones, are now CANCELLED; running contracts are TERMINATED and end on the termination date.
2. `/status` accepted a TERMINATED employee and moved them to INACTIVE or ON_LEAVE, leaving a stale termination date and skipping Reactivate. It is now refused (`INVALID_STATUS_TRANSITION`).
3. The edit form accepted `status`, so a plain PATCH could set TERMINATED without closing contracts. Status is no longer editable there; it only moves through status, terminate and reactivate.
4. A termination date could be set on an ACTIVE employee, and an employee could be created as TERMINATED with no date. Both are refused.
5. Payroll history took the "latest" payment from an unordered relationship (`payments[-1]`), so it could show an older payment's status. It now takes the newest by creation time.
6. The next employee code started from the row count, so after a custom code it scanned upward one query at a time. It is now one past the highest `EMP-` number in use.
7. Search didn't match a full name ("Asha Rao"), and `%`/`_` in the search box acted as wildcards. Both fixed. The department filter is now case-insensitive.
8. An employee's department was free text. It must now be an existing, active department of the company (stored in the list's spelling). The job position stays free text but takes a designation's spelling when it matches one.
9. A manager could be an archived employee. Refused now. Terminate/reactivate on an archived employee are refused too (restore first).
10. The overview's "approved days" added day-based and hour-based leave together. Days and hours are now reported separately, and cancelled allocations are left out of the balance list.

**Documents** (`routers/documents.py`, `services/document_storage.py`)
1. The type check trusted the extension and the browser's content type, and `application/octet-stream` was accepted for every extension, so a program renamed to `.pdf` was stored. The file's first bytes must now match its extension (PDF, PNG, JPEG, WebP, ZIP for .docx/.xlsx, OLE for .doc/.xls, valid UTF-8 text for .txt/.csv).
2. Statuses disagreed: the model allowed VERIFIED / PENDING_REVIEW / EXPIRED, while the router and UI used PENDING_VERIFICATION and REJECTED. One list now (PENDING_REVIEW, VERIFIED, REJECTED, EXPIRED), enforced by the database (migration 0003).
3. Uploads defaulted to the type "OTHER", which wasn't in the type list. OTHER is now a real type, and every type is checked.
4. Files were written straight to their final name, so a crash mid-write left half a document. They are written to a temporary name and renamed.
5. Downloads weren't audited. Every download now writes `employee.document.download` (who opened which ID proof).
6. The download name was the document name without its extension (so "Aadhaar" downloaded with no type), and non-ASCII names had no RFC 5987 form. The stored extension is added, with an ASCII fallback and the exact UTF-8 name.
7. Files could be attached to archived employees. Refused now.
8. The old app had no request-size limit at all (only the 10 MB file check, after the body was read). Now JSON routes are capped at 1 MiB before reading, and only the upload route is allowed up to the file limit.
