/**
 * Shapes returned by the PeoplePay360 API.
 *
 * These mirror the backend Pydantic schemas (backend/app/schemas/) and so
 * keep the backend's snake_case naming deliberately: renaming at the type
 * boundary would mean every view re-maps every field, and a drift between
 * the two names would be invisible to TypeScript. Views map to display
 * shapes at render time instead.
 *
 * Decimal-typed backend fields arrive as strings (FastAPI serializes
 * Decimal that way to avoid float rounding), so they are typed `string`
 * here and parsed with Number() only where arithmetic is needed.
 */

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

// -- Employees -------------------------------------------------------------

export interface EmployeeRead {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  hire_date: string;
  termination_date: string | null;
  department: string;
  job_position: string;
  employee_type: string;
  status: string;
  manager_id: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_identifier: string | null;
  avatar_url: string | null;
  working_schedule_id: string | null;
  user_id: string | null;
  has_bank_details: boolean;
  is_archived: boolean;
  archived_at: string | null;
  archive_reason: string | null;
}

// -- Working schedules -----------------------------------------------------

export interface WorkingScheduleDayRead {
  id: string;
  weekday: number; // 0 = Monday ... 6 = Sunday
  is_working_day: boolean;
  start_time: string | null;
  end_time: string | null;
  break_minutes: number;
}

export interface WorkingScheduleRead {
  id: string;
  name: string;
  code: string;
  schedule_type: string;
  timezone: string;
  weekly_hours: string;
  active: boolean;
  description: string | null;
  days: WorkingScheduleDayRead[];
}

// -- Contracts -------------------------------------------------------------

export interface ContractRead {
  id: string;
  employee_id: string;
  contract_number: string;
  start_date: string;
  end_date: string | null;
  wage: string;
  wage_type: string;
  department: string | null;
  job_position: string | null;
  employment_type: string;
  salary_structure_id: string | null;
  working_schedule_id: string | null;
  status: string;
  terms: string | null;
  is_archived: boolean;
  archived_at: string | null;
  archive_reason: string | null;
}

// -- Attendance ------------------------------------------------------------

export interface AttendanceRead {
  id: string;
  employee_id: string;
  date: string;
  check_in: string | null;
  check_out: string | null;
  worked_hours: string;
  expected_hours: string;
  overtime_hours: string;
  status: string;
  correction_reason: string | null;
  corrected_at: string | null;
}

// -- Time off --------------------------------------------------------------

export interface TimeOffTypeRead {
  id: string;
  name: string;
  code: string;
  unit: string;
  requires_allocation: boolean;
  requires_approval: boolean;
  payroll_integration: boolean;
  is_paid: boolean;
  allow_negative_balance: boolean;
  active: boolean;
  description: string | null;
}

export interface TimeOffAllocationRead {
  id: string;
  employee_id: string;
  time_off_type_id: string;
  allocated_amount: string;
  taken_amount: string;
  remaining_amount: string;
  validity_start: string;
  validity_end: string | null;
  status: string;
}

export interface TimeOffRequestRead {
  id: string;
  employee_id: string;
  time_off_type_id: string;
  allocation_id: string | null;
  start_date: string;
  end_date: string;
  duration: string;
  reason: string | null;
  status: string;
  approved_at: string | null;
  rejection_reason: string | null;
}

// -- Salary configuration --------------------------------------------------

export interface SalaryRuleRead {
  id: string;
  salary_structure_id: string;
  name: string;
  code: string;
  category: string;
  sequence: number;
  computation_type: string;
  amount: string | null;
  percentage: string | null;
  percentage_base: string | null;
  formula: string | null;
  active: boolean;
  description: string | null;
  taxable: boolean;
  contributes_to_gross: boolean;
  contributes_to_net: boolean;
}

export interface SalaryStructureRead {
  id: string;
  name: string;
  code: string;
  description: string | null;
  currency: string;
  active: boolean;
  rule_count: number;
  rules: SalaryRuleRead[];
}

// -- Payroll ---------------------------------------------------------------

export interface PayrunRead {
  id: string;
  name: string;
  reference: string;
  salary_structure_id: string;
  period_start: string;
  period_end: string;
  status: string;
  employee_count: number;
  total_gross: string;
  total_deductions: string;
  total_net: string;
  computed_at: string | null;
  validated_at: string | null;
  paid_at: string | null;
  warnings: Array<Record<string, unknown>> | null;
}

export interface PayslipLineRead {
  id: string;
  rule_name_snapshot: string;
  rule_code_snapshot: string;
  category: string;
  sequence: number;
  base_amount: string | null;
  percentage: string | null;
  amount: string;
  computation_type_snapshot: string;
  formula_snapshot: string | null;
  explanation: string | null;
}

export interface PayslipRead {
  id: string;
  reference: string;
  employee_id: string;
  payrun_id: string | null;
  contract_id: string | null;
  salary_structure_id: string | null;
  period_start: string;
  period_end: string;
  working_days: string;
  worked_days: string;
  leave_days: string;
  unpaid_leave_days: string;
  overtime_hours: string;
  basic_salary: string;
  gross_salary: string;
  total_allowances: string;
  total_deductions: string;
  net_salary: string;
  status: string;
  warnings: Array<Record<string, unknown>> | null;
  lines: PayslipLineRead[];
}

export interface PaymentRead {
  id: string;
  payslip_id: string;
  employee_id: string;
  amount: string;
  payment_date: string | null;
  payment_method: string;
  transaction_reference: string | null;
  status: string;
  notes: string | null;
}

export interface PaymentImportRowError {
  row: number;
  message: string;
  data?: Record<string, string> | null;
}

export interface PaymentImportResult {
  total_rows: number;
  successful_count: number;
  failed_count: number;
  created_count: number;
  updated_count: number;
  errors: PaymentImportRowError[];
  payments: PaymentRead[];
}


// -- Analytics -------------------------------------------------------------

export interface PeriodTotals {
  /** Calendar month of the pay period, as YYYY-MM. */
  period: string;
  gross: string;
  net: string;
  deductions: string;
  employee_count: number;
}

export interface DepartmentBreakdown {
  department: string;
  headcount: number;
  gross: string;
  net: string;
}

export interface LatestPayrunSummary {
  id: string;
  name: string;
  reference: string;
  period_start: string;
  period_end: string;
  status: string;
  employee_count: number;
  total_gross: string;
  total_deductions: string;
  total_net: string;
}

export interface DashboardRead {
  total_employees: number;
  active_employees: number;
  present_today: number;
  on_leave_today: number;
  pending_time_off: number;
  latest_payrun: LatestPayrunSummary | null;
  latest_period: PeriodTotals | null;
  trend: PeriodTotals[];
}

export interface ReportRead {
  period_start: string;
  period_end: string;
  headcount: number;
  total_gross: string;
  total_net: string;
  total_deductions: string;
  payslip_count: number;
  trend: PeriodTotals[];
  by_department: DepartmentBreakdown[];
}

// -- Audit -----------------------------------------------------------------

export interface AuditLogRead {
  id: string;
  user_id: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  ip_address: string | null;
  note: string | null;
  created_at: string;
}
