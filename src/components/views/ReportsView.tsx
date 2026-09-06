"use client";

/**
 * Payroll reporting for the people who actually reconcile payroll.
 *
 * Deliberately no charts. A pie of headcount and a line of gross-vs-net look
 * impressive and answer nothing an HR or payroll manager asks: they need the
 * exact figure per department, the month-on-month movement in rupees, and a
 * CSV they can hand to finance. So this screen is precise numbers in tables -
 * the same rows the export contains, visible on screen rather than hidden
 * behind a download.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { ReportRead } from "@/types/api";
import {
  PageShell,
  PageHeader,
  Section,
  KpiCard,
  Toolbar,
  DataTable,
} from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatINR, formatINRCompact } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "2025-06" -> "Jun 2025". */
function monthLabel(period: string): string {
  const [year, month] = period.split("-");
  return `${MONTH_LABELS[Number(month) - 1] ?? month} ${year}`;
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

interface DeptRow {
  department: string;
  headcount: number;
  gross: number;
  net: number;
  deductions: number;
  /** Share of total payroll cost, as a percentage. */
  share: number;
  /** Average gross per head - the figure that makes departments comparable. */
  perHead: number;
}

interface TrendRow {
  period: string;
  gross: number;
  net: number;
  deductions: number;
  /** Net movement against the previous month, in rupees. */
  delta: number | null;
  deltaPct: number | null;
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

  const totalGross = Number(report?.total_gross ?? 0);
  const totalNet = Number(report?.total_net ?? 0);
  const totalDeductions = totalGross - totalNet;

  const departments: DeptRow[] = useMemo(() => {
    const rows = report?.by_department ?? [];
    return rows
      .map((d) => {
        const gross = Number(d.gross) || 0;
        const net = Number(d.net) || 0;
        return {
          department: d.department,
          headcount: d.headcount,
          gross,
          net,
          deductions: gross - net,
          share: totalGross > 0 ? (gross / totalGross) * 100 : 0,
          perHead: d.headcount > 0 ? gross / d.headcount : 0,
        };
      })
      // Biggest cost centre first: that is the row anyone looks at.
      .sort((a, b) => b.gross - a.gross);
  }, [report, totalGross]);

  const trend: TrendRow[] = useMemo(() => {
    const rows = report?.trend ?? [];
    return rows.map((t, i) => {
      const net = Number(t.net) || 0;
      const previous = i > 0 ? Number(rows[i - 1].net) || 0 : null;
      return {
        period: t.period,
        gross: Number(t.gross) || 0,
        net,
        deductions: Number(t.deductions) || 0,
        delta: previous === null ? null : net - previous,
        deltaPct:
          previous === null || previous === 0 ? null : ((net - previous) / previous) * 100,
      };
    });
  }, [report]);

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

  const headcount = report?.headcount ?? 0;
  const avgPerHead = headcount > 0 ? totalGross / headcount : 0;
  const deductionRate = totalGross > 0 ? (totalDeductions / totalGross) * 100 : 0;

  const deptColumns: Column<DeptRow>[] = [
    {
      key: "department",
      header: "Department",
      render: (d) => <span className="font-medium text-pp-text">{d.department}</span>,
    },
    {
      key: "headcount",
      header: "Headcount",
      numeric: true,
      width: "110px",
      render: (d) => d.headcount,
    },
    {
      key: "gross",
      header: "Gross",
      numeric: true,
      render: (d) => formatINR(d.gross),
    },
    {
      key: "deductions",
      header: "Deductions",
      numeric: true,
      hideBelow: "md",
      render: (d) => (
        <span className="text-pp-text-secondary">{formatINR(d.deductions)}</span>
      ),
    },
    {
      key: "net",
      header: "Net",
      numeric: true,
      render: (d) => <span className="font-medium">{formatINR(d.net)}</span>,
    },
    {
      key: "perHead",
      header: "Avg / head",
      numeric: true,
      hideBelow: "lg",
      render: (d) => (
        <span className="text-pp-text-secondary">{formatINR(Math.round(d.perHead))}</span>
      ),
    },
    {
      // A share column beats a pie chart: it is exact, sortable by eye, and
      // reads correctly in a printed or exported report.
      key: "share",
      header: "% of cost",
      numeric: true,
      width: "150px",
      render: (d) => (
        <div className="flex items-center justify-end gap-2">
          <span className="num text-pp-text-secondary">{d.share.toFixed(1)}%</span>
          <span
            className="h-1.5 w-16 overflow-hidden rounded-full bg-[#F1F5F9]"
            aria-hidden
          >
            <span
              className="block h-full rounded-full bg-pp-primary"
              style={{ width: `${Math.min(d.share, 100)}%` }}
            />
          </span>
        </div>
      ),
    },
  ];

  const trendColumns: Column<TrendRow>[] = [
    {
      key: "period",
      header: "Period",
      render: (t) => <span className="font-medium text-pp-text">{monthLabel(t.period)}</span>,
    },
    { key: "gross", header: "Gross", numeric: true, render: (t) => formatINR(t.gross) },
    {
      key: "deductions",
      header: "Deductions",
      numeric: true,
      hideBelow: "md",
      render: (t) => (
        <span className="text-pp-text-secondary">{formatINR(t.deductions)}</span>
      ),
    },
    {
      key: "net",
      header: "Net paid",
      numeric: true,
      render: (t) => <span className="font-medium">{formatINR(t.net)}</span>,
    },
    {
      // The number a payroll manager is actually looking for: did this month
      // move, by how much, and in which direction.
      key: "delta",
      header: "vs prev month",
      numeric: true,
      width: "170px",
      render: (t) => {
        if (t.delta === null) {
          return <span className="t-meta text-pp-text-muted">—</span>;
        }
        const up = t.delta > 0;
        const flat = Math.abs(t.delta) < 1;
        const Icon = flat ? Minus : up ? TrendingUp : TrendingDown;
        const tone = flat
          ? "text-pp-text-muted"
          : up
            ? "text-pp-warning"
            : "text-pp-success";
        return (
          <span className={`inline-flex items-center justify-end gap-1 ${tone}`}>
            <Icon className="h-3.5 w-3.5" />
            <span className="num">
              {up ? "+" : ""}
              {formatINRCompact(t.delta)}
              {t.deltaPct !== null && (
                <span className="ml-1 t-meta">
                  ({up ? "+" : ""}
                  {t.deltaPct.toFixed(1)}%)
                </span>
              )}
            </span>
          </span>
        );
      },
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Reports"
        description="Payroll cost by department and month, for reconciliation and export."
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={!report || loading}>
            <Download className="h-4 w-4" /> Export CSV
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
            ? "Loading…"
            : `${report?.payslip_count ?? 0} payslip${
                report?.payslip_count === 1 ? "" : "s"
              } counted`}
        </span>
      </Toolbar>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Gross Payroll Cost"
          value={loading ? "—" : formatINRCompact(totalGross)}
          hint="Total for the selected period"
        />
        <KpiCard
          label="Net Disbursed"
          value={loading ? "—" : formatINRCompact(totalNet)}
          hint={
            loading
              ? undefined
              : `${formatINRCompact(totalDeductions)} withheld (${deductionRate.toFixed(1)}%)`
          }
        />
        <KpiCard
          label="Headcount"
          value={loading ? "—" : headcount}
          hint="Employees paid in this period"
        />
        <KpiCard
          label="Average Cost / Head"
          value={loading ? "—" : formatINRCompact(Math.round(avgPerHead))}
          hint="Gross ÷ headcount"
        />
      </div>

      <Section
        title="By department"
        actions={
          <span className="t-meta text-pp-text-muted">
            Sorted by cost · same rows as the CSV export
          </span>
        }
      >
        <DataTable
          columns={deptColumns}
          rows={departments}
          getRowId={(d) => d.department}
          emptyMessage={
            loading ? "Loading…" : "No payroll recorded for the selected period"
          }
        />
        {departments.length > 0 && (
          <div className="mt-2 flex justify-between rounded-md border border-pp-border-light bg-[#F8FAFC] px-3 py-2">
            <span className="t-label text-pp-text">
              Total · {departments.length} department
              {departments.length === 1 ? "" : "s"}
            </span>
            <span className="num t-label text-pp-text">
              {formatINR(totalGross)} gross · {formatINR(totalNet)} net
            </span>
          </div>
        )}
      </Section>

      <Section
        title="Month by month"
        actions={
          <span className="t-meta text-pp-text-muted">
            Movement measured on net paid
          </span>
        }
      >
        <DataTable
          columns={trendColumns}
          rows={trend}
          getRowId={(t) => t.period}
          emptyMessage={loading ? "Loading…" : "No processed payroll in this range"}
        />
      </Section>
    </PageShell>
  );
}
