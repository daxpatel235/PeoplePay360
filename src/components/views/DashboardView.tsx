"use client";

import React from "react";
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
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  PIPELINE_STAGES,
  FINANCIAL_TRENDS,
  INITIAL_AUTHORIZATIONS,
} from "@/data/mock-data";
import { PageShell, PageHeader, KpiCard, Section, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { formatINR, formatINRCompact, cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

const AXIS = { fontSize: 12, fill: "#64748B" };

const chartTooltip = {
  contentStyle: {
    fontSize: 12,
    borderRadius: 6,
    border: "1px solid #E2E8F0",
    boxShadow: "none",
  },
};

export function DashboardView() {
  const router = useRouter();
  const { can } = useAuth();
  const [authorizations, setAuthorizations] = React.useState(INITIAL_AUTHORIZATIONS);

  const decide = (id: string, approved: boolean) => {
    setAuthorizations((prev) =>
      prev.map((a) =>
        a.id === id ? { ...a, status: approved ? "approved" : "rejected" } : a
      )
    );
    toast.success(approved ? "Request approved" : "Request rejected");
  };

  const trendData = FINANCIAL_TRENDS.map((d) => ({
    month: d.month,
    Gross: Math.round(d.gross / 100000),
    Net: Math.round(d.net / 100000),
    Deductions: Math.round(d.deductions / 100000),
  }));

  const pending = authorizations.filter((a) => a.status === "pending");

  return (
    <PageShell>
      <PageHeader
        title="Dashboard"
        description="Workforce and payroll overview for the current period."
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total Employees" value={128} hint="118 full-time · 10 contract" icon={Users} />
        <KpiCard label="Present Today" value="116" hint="90.6% attendance" icon={UserCheck} tone="success" />
        <KpiCard label="On Leave" value="07" hint="5 paid · 2 sick" icon={PlaneTakeoff} tone="warning" />
        <KpiCard
          label="Net Payroll (Sep)"
          value={formatINRCompact(7250000)}
          hint="Gross ₹82.4L · Deductions ₹9.9L"
          icon={IndianRupee}
        />
      </div>

      {/* Payroll pipeline: the core business flow */}
      <Section title="Payroll Cycle">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {PIPELINE_STAGES.map((stage) => (
            <button
              key={stage.step}
              onClick={() => router.push(stage.path)}
              className="rounded-md border border-pp-border-light bg-card p-3 text-left transition-colors hover:bg-[#F8FAFC]"
            >
              <div className="flex items-center justify-between">
                <span className="t-meta text-pp-text-muted">{stage.step}</span>
                <StatusBadge
                  status={stage.tag}
                  tone={
                    stage.status === "done"
                      ? "success"
                      : stage.status === "active"
                      ? "info"
                      : stage.status === "pending"
                      ? "warning"
                      : "neutral"
                  }
                />
              </div>
              <div className="mt-1 text-[14px] font-medium text-pp-text">{stage.name}</div>
              <div className="t-secondary num text-pp-text-secondary">{stage.count}</div>
            </button>
          ))}
        </div>
      </Section>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Trend chart */}
        <div className="lg:col-span-2">
          <Section title="Payroll Trend (₹ Lakh)">
            <div className="rounded-md border border-pp-border-light bg-card p-4">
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
            </div>
          </Section>
        </div>

        {/* Approvals */}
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
                No pending requests
              </div>
            ) : (
              pending.map((a) => (
                <div key={a.id} className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-pp-text">{a.employeeName}</div>
                      <div className="t-meta text-pp-text-secondary">
                        {a.type} · {a.daysOrTerm}
                      </div>
                    </div>
                    <StatusBadge status="Pending" />
                  </div>
                  {can("timeoff:approve") && (
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" className="h-7" onClick={() => decide(a.id, true)}>
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={() => decide(a.id, false)}
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Section>
      </div>
    </PageShell>
  );
}
