"use client";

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
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type {
  DashboardRead,
  EmployeeRead,
  Page,
  TimeOffRequestRead,
  TimeOffTypeRead,
} from "@/types/api";
import { PageShell, PageHeader, KpiCard, Section, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { formatINRCompact } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

const AXIS = { fontSize: 12, fill: "#64748B" };

const chartTooltip = {
  contentStyle: {
    fontSize: 12,
    borderRadius: 6,
    border: "1px solid #E2E8F0",
    boxShadow: "none",
  },
};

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

export function DashboardView() {
  const router = useRouter();
  const { can } = useAuth();
  const canViewDashboard = can("dashboard:view");
  const canApprove = can("timeoff:approve");
  const canViewEmployees = can("employee:view");
  const canViewTimeOff = can("timeoff:view");

  const [summary, setSummary] = useState<DashboardRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<TimeOffRequestRead[]>([]);
  const [employees, setEmployees] = useState<EmployeeRead[]>([]);
  const [types, setTypes] = useState<TimeOffTypeRead[]>([]);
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
      const [empRes, typeRes] = await Promise.allSettled([
        canViewEmployees
          ? api.get<Page<EmployeeRead>>("/employees", { page: 1, page_size: 200 })
          : Promise.reject(new Error("not permitted")),
        canViewTimeOff
          ? api.get<TimeOffTypeRead[]>("/time-off/types")
          : Promise.reject(new Error("not permitted")),
      ]);
      if (empRes.status === "fulfilled") setEmployees(empRes.value.items);
      if (typeRes.status === "fulfilled") setTypes(typeRes.value);
    })();
  }, [canViewEmployees, canViewTimeOff]);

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

  const trendData = (summary?.trend ?? []).map((t) => ({
    month: monthLabel(t.period),
    Gross: Math.round(Number(t.gross) / 100000),
    Net: Math.round(Number(t.net) / 100000),
    Deductions: Math.round(Number(t.deductions) / 100000),
  }));

  const latest = summary?.latest_period;
  const attendanceRate =
    summary && summary.active_employees > 0
      ? Math.round((summary.present_today / summary.active_employees) * 1000) / 10
      : null;

  const payrun = summary?.latest_payrun ?? null;

  return (
    <PageShell>
      <PageHeader
        title="Dashboard"
        description="Workforce and payroll overview for the current period."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Total Employees"
          value={loading ? "-" : summary?.total_employees ?? 0}
          hint={
            summary ? `${summary.active_employees} active` : undefined
          }
          icon={Users}
        />
        <KpiCard
          label="Present Today"
          value={loading ? "-" : summary?.present_today ?? 0}
          hint={attendanceRate !== null ? `${attendanceRate}% of active staff` : undefined}
          icon={UserCheck}
          tone="success"
        />
        <KpiCard
          label="On Leave"
          value={loading ? "-" : summary?.on_leave_today ?? 0}
          hint={
            summary ? `${summary.pending_time_off} awaiting approval` : undefined
          }
          icon={PlaneTakeoff}
          tone="warning"
        />
        <KpiCard
          label={latest ? `Net Payroll (${monthLabel(latest.period)})` : "Net Payroll"}
          value={latest ? formatINRCompact(Number(latest.net)) : "-"}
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

      <Section title="Payroll Cycle">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <PipelineCard
            step="01"
            name="Staff"
            count={summary ? `${summary.active_employees} active` : "-"}
            tag={summary ? `${summary.total_employees} total` : "-"}
            tone="info"
            onClick={() => router.push("/employees")}
          />
          <PipelineCard
            step="02"
            name="Presence"
            count={summary ? `${summary.present_today} in` : "-"}
            tag={attendanceRate !== null ? `${attendanceRate}%` : "-"}
            tone="success"
            onClick={() => router.push("/attendance")}
          />
          <PipelineCard
            step="03"
            name="Leave"
            count={summary ? `${summary.on_leave_today} out` : "-"}
            tag={summary ? `${summary.pending_time_off} pending` : "-"}
            tone={summary && summary.pending_time_off > 0 ? "warning" : "neutral"}
            onClick={() => router.push("/time-off")}
          />
          <PipelineCard
            step="04"
            name="Payrun"
            count={payrun ? payrun.reference : "None yet"}
            tag={payrun ? payrun.status : "-"}
            tone={payrun ? PAYRUN_TONE[payrun.status] ?? "neutral" : "neutral"}
            onClick={() => router.push("/payruns")}
          />
          <PipelineCard
            step="05"
            name="Payout"
            count={payrun ? formatINRCompact(Number(payrun.total_net)) : "-"}
            tag={payrun ? `${payrun.employee_count} staff` : "-"}
            tone={payrun?.status === "PAID" ? "success" : "neutral"}
            onClick={() => router.push("/payments")}
          />
        </div>
      </Section>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section title="Payroll Trend (₹ Lakh)">
            <div className="rounded-md border border-pp-border-light bg-card p-4">
              {trendData.length === 0 ? (
                <div className="flex h-[260px] items-center justify-center t-secondary text-pp-text-muted">
                  {loading ? "Loading..." : "No processed payroll to chart yet"}
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={trendData} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                    <XAxis dataKey="month" tick={AXIS} axisLine={{ stroke: "#E2E8F0" }} tickLine={false} />
                    <YAxis tick={AXIS} axisLine={false} tickLine={false} />
                    <Tooltip {...chartTooltip} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Gross" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Net" fill="var(--chart-2)" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Deductions" fill="var(--chart-4)" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Section>
        </div>

        <Section
          title="Pending Approvals"
          actions={
            <Button variant="ghost" size="sm" onClick={() => router.push("/time-off")}>
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          }
        >
          <div className="rounded-md border border-pp-border-light bg-card divide-y divide-pp-border-light">
            {pending.length === 0 ? (
              <div className="p-6 text-center t-secondary text-pp-text-muted">
                {canApprove ? "No pending requests" : "No approvals assigned to you"}
              </div>
            ) : (
              pending.slice(0, 5).map((request) => {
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
                          {unit}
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
      </div>
    </PageShell>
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
