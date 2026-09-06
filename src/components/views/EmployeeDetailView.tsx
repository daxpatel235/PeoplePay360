"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Mail,
  Phone,
  Calendar,
  Building2,
  Briefcase,
  Wallet,
  Clock,
  CalendarDays,
  AlertTriangle,
  ShieldAlert,
} from "lucide-react";
import { PageShell, PageHeader, Section, StatusBadge } from "@/components/erp";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { RenewContractDialog } from "@/components/contracts/RenewContractDialog";
// The overview returns the full contract shape, so use the shared type rather
// than a narrowed local copy - the renewal dialog needs the fields it carries
// (employee_id, salary_structure_id, working_schedule_id).
import type { ContractRead } from "@/types/api";

interface EmployeeRead {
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
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  bank_identifier: string | null;
  tax_identifier: string | null;
  avatar_url: string | null;
  has_bank_details: boolean;
}

interface Warning {
  code: string;
  severity: string;
  message: string;
}

interface OverviewData {
  employee: EmployeeRead;
  active_contract: ContractRead | null;
  contracts_count: number;
  attendance_summary: {
    period_start: string;
    period_end: string;
    records: number;
    present_days: number;
    absent_days: number;
    missing_checkout_days: number;
    worked_hours: string;
    overtime_hours: string;
    attendance_rate: string;
  };
  time_off_summary: {
    total_requests: number;
    pending: number;
    approved: number;
    refused: number;
    approved_days: string;
  };
  allocation_summary: {
    allocation_id: string;
    type_code: string;
    type_name: string;
    allocated: string;
    taken: string;
    remaining: string;
  }[];
  payroll_summary: {
    payslip_count: number;
    finalized_count: number;
    total_net_paid: string;
    average_net: string;
  };
  latest_payslip: {
    id: string;
    reference: string;
    period_start: string;
    period_end: string;
    gross_salary: string;
    net_salary: string;
    status: string;
  } | null;
  warnings: Warning[];
}

interface PayrollHistoryRow {
  payslip_id: string;
  reference: string;
  period_start: string;
  period_end: string;
  gross_salary: string;
  total_deductions: string;
  net_salary: string;
  status: string;
  payment_status: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On Leave",
  INACTIVE: "Inactive",
  TERMINATED: "Terminated",
};

const EMPLOYEE_TYPE_LABEL: Record<string, string> = {
  FULL_TIME: "Full-Time",
  PART_TIME: "Part-Time",
  CONTRACT: "Contract",
  INTERN: "Intern",
};

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function EmployeeDetailView({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const { can } = useAuth();
  const canEditContracts = can("contract:edit");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [history, setHistory] = useState<PayrollHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renewOpen, setRenewOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, hist] = await Promise.all([
        api.get<OverviewData>(`/employees/${employeeId}/overview`),
        api.get<PayrollHistoryRow[]>(`/employees/${employeeId}/payroll-history`),
      ]);
      setOverview(ov);
      setHistory(hist);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Failed to load employee.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  if (loading) {
    return (
      <PageShell>
        <div className="flex h-64 items-center justify-center t-secondary text-pp-text-secondary">
          Loading employee…
        </div>
      </PageShell>
    );
  }

  if (error || !overview) {
    return (
      <PageShell>
        <div className="flex h-64 flex-col items-center justify-center gap-3 t-secondary text-pp-text-secondary">
          <p>{error ?? "Employee not found."}</p>
          <Button variant="outline" onClick={() => router.push("/employees")}>
            Back to Employees
          </Button>
        </div>
      </PageShell>
    );
  }

  const emp = overview.employee;

  return (
    <PageShell>
      <button
        onClick={() => router.push("/employees")}
        className="mb-1 inline-flex w-fit items-center gap-1 t-secondary text-pp-text-secondary hover:text-pp-text"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Employees
      </button>

      <PageHeader
        title={emp.full_name}
        description={`${emp.job_position} · ${emp.department}`}
      />

      {/* Identity summary bar */}
      <section className="flex flex-col gap-4 rounded-lg border border-pp-border-light bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {emp.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={emp.avatar_url}
              alt=""
              className="h-14 w-14 shrink-0 rounded-full border border-pp-border-light bg-pp-primary-light object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-pp-primary-light text-headline-md text-pp-primary font-semibold">
              {initials(emp.full_name)}
            </div>
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="t-section-title text-pp-text">{emp.full_name}</span>
              <span className="rounded bg-surface-container-low px-1.5 py-0.5 t-meta font-medium text-pp-text-secondary num">
                {emp.employee_code}
              </span>
              <StatusBadge status={STATUS_LABEL[emp.status] ?? emp.status} />
              <span className="rounded bg-surface-container-low px-1.5 py-0.5 t-meta uppercase text-pp-text-secondary">
                {EMPLOYEE_TYPE_LABEL[emp.employee_type] ?? emp.employee_type}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 t-secondary text-pp-text-secondary">
              <span className="inline-flex items-center gap-1">
                <Briefcase className="h-3.5 w-3.5 text-pp-text-muted" />
                {emp.job_position}
              </span>
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-pp-text-muted" />
                {emp.department}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-pp-text-muted" />
                Joined {formatDate(emp.hire_date)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {overview.warnings.length > 0 && (
        <div className="space-y-2">
          {overview.warnings.map((w) => {
            // An expiring contract is actionable, so the warning that reports
            // it also offers the fix instead of leaving the user to work out
            // where renewal lives.
            const canRenew =
              w.code === "CONTRACT_EXPIRING" &&
              canEditContracts &&
              !!overview.active_contract?.end_date;
            return (
              <div
                key={w.code}
                className={`flex items-center gap-2 rounded-md border px-3 py-2 t-secondary ${
                  w.severity === "ERROR"
                    ? "border-pp-error/30 bg-pp-error-bg text-pp-error"
                    : "border-pp-warning/30 bg-pp-warning-bg text-pp-warning"
                }`}
              >
                {w.severity === "ERROR" ? (
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                <span className="min-w-0 flex-1">{w.message}</span>
                {canRenew && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 bg-card"
                    onClick={() => setRenewOpen(true)}
                  >
                    Renew
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard
          icon={Wallet}
          label="Latest Net Salary"
          value={overview.latest_payslip ? formatINR(Number(overview.latest_payslip.net_salary)) : "—"}
          sub={overview.latest_payslip ? `Status: ${overview.latest_payslip.status}` : "No payslips yet"}
        />
        <KpiCard
          icon={Clock}
          label="Attendance Rate (MTD)"
          value={`${overview.attendance_summary.attendance_rate}%`}
          sub={`${overview.attendance_summary.present_days} present · ${overview.attendance_summary.absent_days} absent`}
        />
        <KpiCard
          icon={CalendarDays}
          label="Time Off Approved"
          value={`${overview.time_off_summary.approved_days} days`}
          sub={`${overview.time_off_summary.pending} pending request${overview.time_off_summary.pending === 1 ? "" : "s"}`}
        />
        <KpiCard
          icon={Briefcase}
          label="Contracts"
          value={String(overview.contracts_count)}
          sub={overview.active_contract ? `Active: ${overview.active_contract.contract_number}` : "No active contract"}
        />
      </div>

      <Tabs defaultValue="overview">
        <TabsList variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="personal">Personal</TabsTrigger>
          <TabsTrigger value="employment">Employment</TabsTrigger>
          <TabsTrigger value="time-off">Time Off</TabsTrigger>
          <TabsTrigger value="payroll">Payroll</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="pt-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Section title="Contact">
              <div className="space-y-2.5 rounded-lg border border-pp-border-light bg-card p-4 t-secondary">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-pp-text-secondary">
                    <Mail className="h-3.5 w-3.5 text-pp-text-muted" /> Work Email
                  </span>
                  <a href={`mailto:${emp.email}`} className="font-medium text-pp-primary hover:underline">
                    {emp.email}
                  </a>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-pp-text-secondary">
                    <Phone className="h-3.5 w-3.5 text-pp-text-muted" /> Phone
                  </span>
                  <span className="font-medium text-pp-text num">{emp.phone ?? "—"}</span>
                </div>
              </div>
            </Section>

            <Section title="Active Contract">
              <div className="rounded-lg border border-pp-border-light bg-card p-4 t-secondary">
                {overview.active_contract ? (
                  <div className="space-y-2">
                    <Row label="Contract No." value={overview.active_contract.contract_number} mono />
                    <Row
                      label="Wage"
                      value={`${formatINR(Number(overview.active_contract.wage))} / ${overview.active_contract.wage_type.toLowerCase()}`}
                    />
                    <Row label="Start Date" value={formatDate(overview.active_contract.start_date)} />
                    <Row label="End Date" value={formatDate(overview.active_contract.end_date)} />
                    <Row label="Status" value={<StatusBadge status={overview.active_contract.status} />} />
                    {canEditContracts && overview.active_contract.end_date && (
                      <div className="flex justify-end border-t border-pp-border-light pt-2.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          onClick={() => setRenewOpen(true)}
                        >
                          Renew Contract
                        </Button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-pp-text-muted">No active contract on file.</p>
                )}
              </div>
            </Section>
          </div>
        </TabsContent>

        <TabsContent value="personal" className="pt-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Section title="Demographic Information">
              <div className="space-y-2 rounded-lg border border-pp-border-light bg-card p-4 t-secondary">
                <Row label="Date of Birth" value={formatDate(emp.date_of_birth)} />
                <Row label="Gender" value={emp.gender ?? "—"} />
              </div>
            </Section>
            <Section title="Address">
              <div className="rounded-lg border border-pp-border-light bg-card p-4 t-secondary text-pp-text">
                {emp.address || emp.city ? (
                  <p className="leading-relaxed">
                    {[emp.address, emp.city, emp.state, emp.postal_code, emp.country]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                ) : (
                  <p className="text-pp-text-muted">No address on file.</p>
                )}
              </div>
            </Section>
            <Section title="Bank & Tax Details">
              <div className="space-y-2 rounded-lg border border-pp-border-light bg-card p-4 t-secondary">
                <Row label="Bank Name" value={emp.bank_name ?? "—"} />
                <Row label="Account Holder" value={emp.bank_account_holder ?? "—"} />
                <Row label="Account Number" value={emp.bank_account_number ?? "—"} mono />
                <Row label="IFSC / Routing Code" value={emp.bank_identifier ?? "—"} mono />
                <Row label="Tax Identifier" value={emp.tax_identifier ?? "—"} mono />
              </div>
            </Section>
          </div>
        </TabsContent>

        <TabsContent value="employment" className="pt-4">
          <Section title="Employment Details">
            <div className="grid grid-cols-1 gap-2 rounded-lg border border-pp-border-light bg-card p-4 t-secondary sm:grid-cols-2">
              <Row label="Employee Code" value={emp.employee_code} mono />
              <Row label="Employment Type" value={EMPLOYEE_TYPE_LABEL[emp.employee_type] ?? emp.employee_type} />
              <Row label="Department" value={emp.department} />
              <Row label="Job Position" value={emp.job_position} />
              <Row label="Hire Date" value={formatDate(emp.hire_date)} />
              <Row label="Termination Date" value={formatDate(emp.termination_date)} />
              <Row label="Status" value={<StatusBadge status={STATUS_LABEL[emp.status] ?? emp.status} />} />
              <Row label="Total Contracts" value={String(overview.contracts_count)} />
            </div>
          </Section>
        </TabsContent>

        <TabsContent value="time-off" className="pt-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Section title="Time Off Summary">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-pp-border-light bg-card p-4 t-secondary">
                <Row label="Total Requests" value={String(overview.time_off_summary.total_requests)} />
                <Row label="Pending" value={String(overview.time_off_summary.pending)} />
                <Row label="Approved" value={String(overview.time_off_summary.approved)} />
                <Row label="Refused" value={String(overview.time_off_summary.refused)} />
                <Row label="Approved Days" value={`${overview.time_off_summary.approved_days} days`} />
              </div>
            </Section>
            <Section title="Leave Allocations">
              {overview.allocation_summary.length === 0 ? (
                <div className="rounded-lg border border-pp-border-light bg-card p-4 t-secondary text-pp-text-muted">
                  No leave allocations on file.
                </div>
              ) : (
                <div className="divide-y divide-pp-border-light rounded-lg border border-pp-border-light bg-card">
                  {overview.allocation_summary.map((a) => (
                    <div key={a.allocation_id} className="flex items-center justify-between px-4 py-2.5 t-secondary">
                      <span className="text-pp-text">{a.type_name}</span>
                      <span className="num text-pp-text-secondary">
                        {a.taken} / {a.allocated} used · {a.remaining} left
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </div>
        </TabsContent>

        <TabsContent value="payroll" className="pt-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-1">
              <Section title="Payroll Summary">
                <div className="space-y-2 rounded-lg border border-pp-border-light bg-card p-4 t-secondary">
                  <Row label="Payslip Count" value={String(overview.payroll_summary.payslip_count)} />
                  <Row label="Finalized" value={String(overview.payroll_summary.finalized_count)} />
                  <Row label="Total Net Paid" value={formatINR(Number(overview.payroll_summary.total_net_paid))} />
                  <Row label="Average Net" value={formatINR(Number(overview.payroll_summary.average_net))} />
                </div>
              </Section>
            </div>
            <div className="lg:col-span-2">
              <Section title="Payslip History">
                {history.length === 0 ? (
                  <div className="rounded-lg border border-pp-border-light bg-card p-4 t-secondary text-pp-text-muted">
                    No payslips generated yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-pp-border-light bg-card">
                    <table className="w-full text-left t-table">
                      <thead className="border-b border-pp-border-light bg-surface-container-low t-table-head uppercase text-pp-text-secondary">
                        <tr>
                          <th className="px-3 py-2">Period</th>
                          <th className="px-3 py-2">Reference</th>
                          <th className="px-3 py-2 text-right">Net Salary</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-pp-border-light">
                        {history.map((row) => (
                          <tr key={row.payslip_id}>
                            <td className="px-3 py-2 num text-pp-text">
                              {formatDate(row.period_start)} – {formatDate(row.period_end)}
                            </td>
                            <td className="px-3 py-2 num text-pp-text-secondary">{row.reference}</td>
                            <td className="px-3 py-2 text-right num font-medium text-pp-text">
                              {formatINR(Number(row.net_salary))}
                            </td>
                            <td className="px-3 py-2">
                              <StatusBadge status={row.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <RenewContractDialog
        contract={overview.active_contract}
        employeeName={emp.full_name}
        open={renewOpen}
        onOpenChange={setRenewOpen}
        onRenewed={load}
      />
    </PageShell>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-lg border border-pp-border-light bg-card p-3">
      <div className="mb-1 flex items-center justify-between text-pp-text-muted">
        <span className="t-meta uppercase tracking-wide">{label}</span>
        <Icon className="h-4 w-4 text-pp-primary" />
      </div>
      <div className="t-kpi text-pp-text num">{value}</div>
      <div className="mt-0.5 t-meta text-pp-text-muted">{sub}</div>
    </div>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className="text-pp-text-secondary">{label}</span>
      <span className={`font-medium text-pp-text ${mono ? "num" : ""}`}>{value}</span>
    </div>
  );
}
