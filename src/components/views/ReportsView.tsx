"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { ReportRead } from "@/types/api";
import { PageShell, PageHeader, Section, KpiCard, Toolbar } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatINRCompact } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

const AXIS = { fontSize: 12, fill: "#64748B" };
const TOOLTIP = {
  contentStyle: {
    fontSize: 12,
    borderRadius: 6,
    border: "1px solid #E2E8F0",
    boxShadow: "none",
  },
};
const PIE_COLORS = ["#0F766E", "#14B8A6", "#16A34A", "#D97706", "#64748B", "#115E59"];

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "2025-06" -> "Jun 25". */
function monthLabel(period: string): string {
  const [year, month] = period.split("-");
  return `${MONTH_LABELS[Number(month) - 1] ?? month} ${year.slice(2)}`;
}

/** Rows for the CSV export, mirroring the department table on screen. */
function toCsv(report: ReportRead): string {
  const header = ["Department", "Headcount", "Gross", "Net"];
  const rows = report.by_department.map((d) => [
    // Quote the label: a department name may legitimately contain a comma.
    `"${d.department.replace(/"/g, '""')}"`,
    String(d.headcount),
    d.gross,
    d.net,
  ]);
  const totals = [
    '"Total"',
    String(report.headcount),
    report.total_gross,
    report.total_net,
  ];
  return [header.join(","), ...rows.map((r) => r.join(",")), totals.join(",")].join("\n");
}

function startOfYear(): string {
  return `${new Date().getFullYear()}-01-01`;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ReportsView() {
  const { can } = useAuth();
  const canView = can("reports:view");

  const [report, setReport] = useState<ReportRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [periodStart, setPeriodStart] = useState(startOfYear);
  const [periodEnd, setPeriodEnd] = useState(today);

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setReport(
        await api.get<ReportRead>("/analytics/reports", {
          period_start: periodStart,
          period_end: periodEnd,
          months: 12,
        })
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }, [canView, periodStart, periodEnd]);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  const trend = useMemo(
    () =>
      (report?.trend ?? []).map((t) => ({
        month: monthLabel(t.period),
        Gross: Math.round(Number(t.gross) / 100000),
        Net: Math.round(Number(t.net) / 100000),
      })),
    [report]
  );

  const byDept = useMemo(
    () =>
      (report?.by_department ?? [])
        .filter((d) => d.headcount > 0)
        .map((d) => ({ name: d.department, value: d.headcount })),
    [report]
  );

  const costByDept = useMemo(
    () =>
      (report?.by_department ?? [])
        .filter((d) => Number(d.gross) > 0)
        .map((d) => ({ name: d.department, Cost: Math.round(Number(d.gross) / 100000) })),
    [report]
  );

  const exportCsv = () => {
    if (!report) return;
    const blob = new Blob([toCsv(report)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `payroll-report-${report.period_start}-to-${report.period_end}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Report exported.");
  };

  const totalGross = Number(report?.total_gross ?? 0);
  const headcount = report?.headcount ?? 0;

  return (
    <PageShell>
      <PageHeader
        title="Reports"
        description="Payroll cost analysis and workforce distribution."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={!report || loading}>
            <Download className="h-4 w-4" /> Export
          </Button>
        }
      />

      <Toolbar>
        <div className="flex items-end gap-2">
          <div className="space-y-1.5">
            <Label className="t-label text-pp-text">From</Label>
            <Input
              type="date"
              value={periodStart}
              max={periodEnd}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="num h-8 w-[150px]"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="t-label text-pp-text">To</Label>
            <Input
              type="date"
              value={periodEnd}
              min={periodStart}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="num h-8 w-[150px]"
            />
          </div>
        </div>
        <span className="ml-auto t-meta text-pp-text-muted">
          {loading
            ? "Loading..."
            : `${report?.payslip_count ?? 0} payslip${
                report?.payslip_count === 1 ? "" : "s"
              } counted`}
        </span>
      </Toolbar>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Payroll Cost"
          value={loading ? "-" : formatINRCompact(totalGross)}
          hint="Gross, for the selected period"
        />
        <KpiCard
          label="Net Disbursed"
          value={loading ? "-" : formatINRCompact(Number(report?.total_net ?? 0))}
        />
        <KpiCard label="Headcount" value={loading ? "-" : headcount} hint="Active employees" />
        <KpiCard label="Departments" value={loading ? "-" : byDept.length} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Payroll Trend (₹ Lakh)">
          <div className="rounded-md border border-pp-border-light bg-card p-4">
            {trend.length === 0 ? (
              <EmptyChart loading={loading} />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={trend} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="month" tick={AXIS} axisLine={{ stroke: "#E2E8F0" }} tickLine={false} />
                  <YAxis tick={AXIS} axisLine={false} tickLine={false} />
                  <Tooltip {...TOOLTIP} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="Gross" stroke="var(--chart-1)" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="Net" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Section>

        <Section title="Headcount by Department">
          <div className="rounded-md border border-pp-border-light bg-card p-4">
            {byDept.length === 0 ? (
              <EmptyChart loading={loading} />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={byDept}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={85}
                    paddingAngle={2}
                  >
                    {byDept.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip {...TOOLTIP} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </Section>
      </div>

      <Section title="Payroll Cost by Department (₹ Lakh)">
        <div className="rounded-md border border-pp-border-light bg-card p-4">
          {costByDept.length === 0 ? (
            <EmptyChart loading={loading} height={260} />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={costByDept} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis dataKey="name" tick={AXIS} axisLine={{ stroke: "#E2E8F0" }} tickLine={false} />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} />
                <Tooltip {...TOOLTIP} />
                <Bar dataKey="Cost" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Section>
    </PageShell>
  );
}

function EmptyChart({ loading, height = 240 }: { loading: boolean; height?: number }) {
  return (
    <div
      className="flex items-center justify-center t-secondary text-pp-text-muted"
      style={{ height }}
    >
      {loading ? "Loading..." : "No data for the selected period"}
    </div>
  );
}
