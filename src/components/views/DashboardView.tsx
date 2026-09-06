"use client";

/**
 * The screen someone opens first thing in the morning.
 *
 * Deliberately no charts. A six-month bar chart of gross-vs-net is something
 * you glance at once and never act on; what an HR or payroll manager actually
 * needs on opening the app is "what is waiting on me, and what do I click to
 * clear it". So this is: today's numbers, the payroll cycle as a set of
 * jump-off points, and a work queue with the decision buttons inline.
 *
 * The month-on-month payroll figures still exist in exact form on Reports,
 * where reconciliation actually happens.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Users,
  UserCheck,
  PlaneTakeoff,
  IndianRupee,
  ArrowRight,
  Check,
  X,
  AlertTriangle,
  FileWarning,
  CalendarClock,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type {
  ContractRead,
  DashboardRead,
  EmployeeRead,
  Page,
  TimeOffRequestRead,
  TimeOffTypeRead,
} from "@/types/api";
import { PageShell, PageHeader, KpiCard, Section, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { formatINR, formatINRCompact } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "2025-06" -> "Jun". */
function monthLabel(period: string): string {
  const month = Number(period.slice(5, 7));
  return MONTH_LABELS[month - 1] ?? period;
}

const PAYRUN_TONE: Record<string, "success" | "info" | "warning" | "neutral"> = {
  PAID: "success",
  VALIDATED: "success",
  COMPUTED: "info",
  DRAFT: "warning",
  CANCELLED: "neutral",
};

/** What the payroll manager should do next, given where the payrun is. */
const PAYRUN_NEXT_STEP: Record<string, string> = {
  DRAFT: "Compute this payrun to generate payslips.",
  COMPUTED: "Review the figures, then validate to lock them.",
  VALIDATED: "Ready to pay — release the payments.",
  PAID: "This period is settled.",
  CANCELLED: "This payrun was cancelled.",
};

/** Contracts ending within this window are worth flagging. */
const EXPIRY_WINDOW_DAYS = 45;

function daysUntil(dateStr: string): number {
  const end = new Date(dateStr);
  const now = new Date();
  end.setHours(0, 0, 0, 0);
  now.setHours(0, 0, 0, 0);
  return Math.round((end.getTime() - now.getTime()) / 86_400_000);
}

export function DashboardView() {
  const router = useRouter();
  const { can } = useAuth();
  const canViewDashboard = can("dashboard:view");
  const canApprove = can("timeoff:approve");
  const canViewEmployees = can("employee:view");
  const canViewTimeOff = can("timeoff:view");
  const canViewContracts = can("contract:view");
  const canRunPayroll = can("payrun:run");

  const [summary, setSummary] = useState<DashboardRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<TimeOffRequestRead[]>([]);
  const [employees, setEmployees] = useState<EmployeeRead[]>([]);
  const [types, setTypes] = useState<TimeOffTypeRead[]>([]);
  const [contracts, setContracts] = useState<ContractRead[]>([]);
  const [deciding, setDeciding] = useState<string | null>(null);

  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );
  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);

  const loadSummary = useCallback(async () => {
    if (!canViewDashboard) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setSummary(await api.get<DashboardRead>("/analytics/dashboard", { months: 6 }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load the dashboard.");
    } finally {
      setLoading(false);
    }
  }, [canViewDashboard]);

  const loadPending = useCallback(async () => {
    if (!canApprove) return;
    try {
      setPending(await api.get<TimeOffRequestRead[]>("/time-off/pending"));
    } catch {
      // The approvals panel is secondary here; the Time Off screen surfaces
      // the error properly, so a failure just leaves this list empty.
    }
  }, [canApprove]);

  useEffect(() => {
    (async () => {
      await Promise.all([loadSummary(), loadPending()]);
    })();
  }, [loadSummary, loadPending]);

  useEffect(() => {
    (async () => {
      const [empRes, typeRes, contractRes] = await Promise.allSettled([
        canViewEmployees
          ? api.get<Page<EmployeeRead>>("/employees", { page: 1, page_size: 200 })
          : Promise.reject(new Error("not permitted")),
        canViewTimeOff
          ? api.get<TimeOffTypeRead[]>("/time-off/types")
          : Promise.reject(new Error("not permitted")),
        canViewContracts
          ? api.get<Page<ContractRead>>("/contracts", {
              page: 1,
              page_size: 200,
              status: "ACTIVE",
            })
          : Promise.reject(new Error("not permitted")),
      ]);
      if (empRes.status === "fulfilled") setEmployees(empRes.value.items);
      if (typeRes.status === "fulfilled") setTypes(typeRes.value);
      if (contractRes.status === "fulfilled") setContracts(contractRes.value.items);
    })();
  }, [canViewEmployees, canViewTimeOff, canViewContracts]);

  const decide = async (request: TimeOffRequestRead, approved: boolean) => {
    if (!approved) {
      // Refusal requires a reason, which belongs on the Time Off screen.
      router.push("/time-off");
      return;
    }
    setDeciding(request.id);
    try {
      await api.post(`/time-off/${request.id}/approve`);
      toast.success("Request approved. The employee has been notified.");
      await Promise.all([loadPending(), loadSummary()]);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to approve the request.");
    } finally {
      setDeciding(null);
    }
  };

  const latest = summary?.latest_period;
  const attendanceRate =
    summary && summary.active_employees > 0
      ? Math.round((summary.present_today / summary.active_employees) * 1000) / 10
      : null;

  const payrun = summary?.latest_payrun ?? null;

  /** Fixed-term contracts running out soon - a real HR to-do, not a metric. */
  const expiringContracts = useMemo(
    () =>
      contracts
        .filter((c) => !!c.end_date && !c.is_archived)
        .map((c) => ({ contract: c, days: daysUntil(c.end_date as string) }))
        .filter(({ days }) => days <= EXPIRY_WINDOW_DAYS)
        .sort((a, b) => a.days - b.days),
    [contracts]
  );

  /** Active staff who cannot be paid until someone fills in their bank details. */
  const missingBankDetails = useMemo(
    () =>
      employees.filter(
        (e) => e.status === "ACTIVE" && !e.is_archived && !e.has_bank_details
      ),
    [employees]
  );

  const hasWork =
    pending.length > 0 || expiringContracts.length > 0 || missingBankDetails.length > 0;

  return (
    <PageShell>
      <PageHeader
        title="Dashboard"
        description="Where things stand today, and what is waiting on you."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Total Employees"
          value={loading ? "—" : summary?.total_employees ?? 0}
          hint={summary ? `${summary.active_employees} active` : undefined}
          icon={Users}
        />
        <KpiCard
          label="Present Today"
          value={loading ? "—" : summary?.present_today ?? 0}
          hint={attendanceRate !== null ? `${attendanceRate}% of active staff` : undefined}
          icon={UserCheck}
          tone="success"
        />
        <KpiCard
          label="On Leave"
          value={loading ? "—" : summary?.on_leave_today ?? 0}
          hint={summary ? `${summary.pending_time_off} awaiting approval` : undefined}
          icon={PlaneTakeoff}
          tone="warning"
        />
        <KpiCard
          label={latest ? `Net Payroll (${monthLabel(latest.period)})` : "Net Payroll"}
          value={latest ? formatINRCompact(Number(latest.net)) : "—"}
          hint={
            latest
              ? `Gross ${formatINRCompact(Number(latest.gross))} · Deductions ${formatINRCompact(
                  Number(latest.deductions)
                )}`
              : "No payroll processed yet"
          }
          icon={IndianRupee}
        />
      </div>

      <Section title="Payroll cycle">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <PipelineCard
            step="01"
            name="Staff"
            count={summary ? `${summary.active_employees} active` : "—"}
            tag={summary ? `${summary.total_employees} total` : "—"}
            tone="info"
            onClick={() => router.push("/employees")}
          />
          <PipelineCard
            step="02"
            name="Presence"
            count={summary ? `${summary.present_today} in` : "—"}
            tag={attendanceRate !== null ? `${attendanceRate}%` : "—"}
            tone="success"
            onClick={() => router.push("/attendance")}
          />
          <PipelineCard
            step="03"
            name="Leave"
            count={summary ? `${summary.on_leave_today} out` : "—"}
            tag={summary ? `${summary.pending_time_off} pending` : "—"}
            tone={summary && summary.pending_time_off > 0 ? "warning" : "neutral"}
            onClick={() => router.push("/time-off")}
          />
          <PipelineCard
            step="04"
            name="Payrun"
            count={payrun ? payrun.reference : "None yet"}
            tag={payrun ? payrun.status : "—"}
            tone={payrun ? PAYRUN_TONE[payrun.status] ?? "neutral" : "neutral"}
            onClick={() => router.push("/payruns")}
          />
          <PipelineCard
            step="05"
            name="Payout"
            count={payrun ? formatINRCompact(Number(payrun.total_net)) : "—"}
            tag={payrun ? `${payrun.employee_count} staff` : "—"}
            tone={payrun?.status === "PAID" ? "success" : "neutral"}
            onClick={() => router.push("/payments")}
          />
        </div>
      </Section>

      {/* The current payrun, stated in words, with the next action on it. This
          replaced a six-month bar chart: "what do I do with this payrun" is
          the question a payroll manager actually has open. */}
      {payrun && (
        <Section title="Current payrun">
          <div className="rounded-md border border-pp-border-light bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-pp-text-muted" />
                  <span className="text-[14px] font-medium text-pp-text">
                    {payrun.reference}
                  </span>
                  <StatusBadge
                    status={payrun.status}
                    tone={PAYRUN_TONE[payrun.status] ?? "neutral"}
                  />
                </div>
                <p className="mt-1 t-secondary text-pp-text-secondary">
                  {PAYRUN_NEXT_STEP[payrun.status] ?? "Open the payrun for details."}
                </p>
              </div>
              {canRunPayroll && payrun.status !== "PAID" && (
                <Button size="sm" onClick={() => router.push("/payruns")}>
                  Open payrun <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-pp-border-light pt-3 sm:grid-cols-4">
              <Figure label="Employees" value={String(payrun.employee_count)} />
              <Figure label="Gross" value={formatINR(Number(payrun.total_gross))} />
              <Figure
                label="Deductions"
                value={formatINR(
                  Number(payrun.total_gross) - Number(payrun.total_net)
                )}
              />
              <Figure label="Net payable" value={formatINR(Number(payrun.total_net))} emphasis />
            </div>
          </div>
        </Section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Section
          title="Leave awaiting your decision"
          actions={
            <Button variant="ghost" size="sm" onClick={() => router.push("/time-off")}>
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          }
        >
          <div className="divide-y divide-pp-border-light rounded-md border border-pp-border-light bg-card">
            {pending.length === 0 ? (
              <div className="p-6 text-center t-secondary text-pp-text-muted">
                {canApprove
                  ? "Nothing waiting — all leave requests are decided."
                  : "Leave approvals are handled by the HR Manager."}
              </div>
            ) : (
              pending.slice(0, 6).map((request) => {
                const employee = employeeById.get(request.employee_id);
                const type = typeById.get(request.time_off_type_id);
                const unit = type?.unit === "HOURS" ? "h" : "d";
                return (
                  <div key={request.id} className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-pp-text">
                          {employee?.full_name ??
                            `Employee ${request.employee_id.slice(0, 8)}`}
                        </div>
                        <div className="t-meta text-pp-text-secondary">
                          {type?.name ?? "Leave"} · {Number(request.duration)}
                          {unit} · from{" "}
                          {new Date(request.start_date).toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                          })}
                        </div>
                      </div>
                      <StatusBadge status="Pending" />
                    </div>
                    {canApprove && (
                      <div className="mt-2 flex gap-2">
                        <Button
                          size="sm"
                          className="h-7"
                          disabled={deciding === request.id}
                          onClick={() => void decide(request, true)}
                        >
                          <Check className="h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          disabled={deciding === request.id}
                          onClick={() => void decide(request, false)}
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </Section>

        {/* Two real blockers, both of which stop payroll if ignored. This is
            what belongs on a dashboard: things that need fixing, not history. */}
        <Section title="Needs attention">
          <div className="space-y-2">
            {!hasWork && (
              <div className="rounded-md border border-pp-border-light bg-card p-6 text-center t-secondary text-pp-text-muted">
                Nothing needs attention right now.
              </div>
            )}

            {missingBankDetails.length > 0 && (
              <AttentionCard
                icon={FileWarning}
                tone="warning"
                title={`${missingBankDetails.length} employee${
                  missingBankDetails.length === 1 ? "" : "s"
                } cannot be paid`}
                body={
                  <>
                    Missing bank details:{" "}
                    {missingBankDetails
                      .slice(0, 3)
                      .map((e) => e.full_name)
                      .join(", ")}
                    {missingBankDetails.length > 3 &&
                      ` and ${missingBankDetails.length - 3} more`}
                    . Payments will fail for them until this is filled in.
                  </>
                }
                actionLabel="Open employees"
                onAction={() => router.push("/employees")}
              />
            )}

            {expiringContracts.length > 0 && (
              <AttentionCard
                icon={CalendarClock}
                tone="warning"
                title={`${expiringContracts.length} contract${
                  expiringContracts.length === 1 ? "" : "s"
                } ending soon`}
                body={
                  <>
                    {expiringContracts.slice(0, 3).map(({ contract, days }, i) => (
                      <span key={contract.id}>
                        {i > 0 && ", "}
                        {employeeById.get(contract.employee_id)?.full_name ??
                          contract.contract_number}{" "}
                        <span className="text-pp-text-muted">
                          ({days < 0
                            ? `${Math.abs(days)}d overdue`
                            : days === 0
                              ? "today"
                              : `${days}d`}
                          )
                        </span>
                      </span>
                    ))}
                    {expiringContracts.length > 3 &&
                      ` and ${expiringContracts.length - 3} more`}
                    . Renew or terminate before the end date.
                  </>
                }
                actionLabel="Open contracts"
                onAction={() => router.push("/contracts")}
              />
            )}

            {pending.length > 0 && (
              <AttentionCard
                icon={AlertTriangle}
                tone="info"
                title={`${pending.length} leave request${
                  pending.length === 1 ? "" : "s"
                } pending`}
                body="Unapproved leave is not reflected in payroll worked-days until it is decided."
                actionLabel="Review leave"
                onAction={() => router.push("/time-off")}
              />
            )}
          </div>
        </Section>
      </div>
    </PageShell>
  );
}

function Figure({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div>
      <div className="t-meta text-pp-text-muted">{label}</div>
      <div
        className={
          emphasis
            ? "num text-[15px] font-semibold text-pp-text"
            : "num text-[14px] text-pp-text"
        }
      >
        {value}
      </div>
    </div>
  );
}

function AttentionCard({
  icon: Icon,
  tone,
  title,
  body,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tone: "warning" | "info";
  title: string;
  body: React.ReactNode;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="rounded-md border border-pp-border-light bg-card p-3">
      <div className="flex items-start gap-2.5">
        <Icon
          className={`mt-0.5 h-4 w-4 shrink-0 ${
            tone === "warning" ? "text-pp-warning" : "text-pp-text-muted"
          }`}
        />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-pp-text">{title}</div>
          <p className="mt-0.5 t-secondary text-pp-text-secondary">{body}</p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-1.5 h-7 px-0 hover:bg-transparent"
            onClick={onAction}
          >
            {actionLabel} <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function PipelineCard({
  step,
  name,
  count,
  tag,
  tone,
  onClick,
}: {
  step: string;
  name: string;
  count: string;
  tag: string;
  tone: "success" | "info" | "warning" | "neutral";
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-md border border-pp-border-light bg-card p-3 text-left transition-colors hover:bg-[#F8FAFC]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="t-meta text-pp-text-muted">{step}</span>
        <StatusBadge status={tag} tone={tone} />
      </div>
      <div className="mt-1 text-[14px] font-medium text-pp-text">{name}</div>
      <div className="t-secondary num truncate text-pp-text-secondary">{count}</div>
    </button>
  );
}
