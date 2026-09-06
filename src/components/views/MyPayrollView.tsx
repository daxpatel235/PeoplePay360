"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Wallet, TrendingUp, Receipt } from "lucide-react";
import { PageShell, PageHeader, Section, StatusBadge } from "@/components/erp";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import {
  PayslipDownloadButton,
  PayslipPrintButton,
} from "@/components/payroll/PayslipDownloadButton";
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";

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

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function quarterOf(month: number): number {
  return Math.floor(month / 3) + 1;
}

const RANGE_OPTIONS = [
  { value: "all", label: "All time" },
  { value: "ytd", label: "This year" },
  { value: "quarter", label: "This quarter" },
  { value: "month", label: "This month" },
] as const;

export function MyPayrollView() {
  const [history, setHistory] = useState<PayrollHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<(typeof RANGE_OPTIONS)[number]["value"]>("all");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<PayrollHistoryRow[]>("/me/payroll-history");
      setHistory(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load your payroll history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  const filtered = useMemo(() => {
    if (range === "all") return history;
    const now = new Date();
    return history.filter((row) => {
      const start = new Date(row.period_start);
      if (range === "ytd") return start.getFullYear() === now.getFullYear();
      if (range === "quarter") {
        return (
          start.getFullYear() === now.getFullYear() &&
          quarterOf(start.getMonth()) === quarterOf(now.getMonth())
        );
      }
      if (range === "month") {
        return (
          start.getFullYear() === now.getFullYear() && start.getMonth() === now.getMonth()
        );
      }
      return true;
    });
  }, [history, range]);

  const totals = useMemo(() => {
    const finalized = filtered.filter((r) => r.status === "VALIDATED" || r.status === "PAID");
    const totalNet = finalized.reduce((sum, r) => sum + Number(r.net_salary), 0);
    const latest = filtered[0];
    return {
      totalNet,
      count: finalized.length,
      latestNet: latest ? Number(latest.net_salary) : 0,
      latestStatus: latest?.status ?? null,
    };
  }, [filtered]);

  return (
    <PageShell>
      <PageHeader
        title="My Payroll"
        description="Your own payslip history and current payroll status - month, quarter, or year at a time."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiCard
          icon={Wallet}
          label="Latest Net Salary"
          value={totals.latestNet ? formatINR(totals.latestNet) : "—"}
          sub={totals.latestStatus ? `Status: ${totals.latestStatus}` : "No payslips yet"}
        />
        <KpiCard
          icon={TrendingUp}
          label="Total Net Paid (selected range)"
          value={formatINR(totals.totalNet)}
          sub={`${totals.count} finalized payslip${totals.count === 1 ? "" : "s"}`}
        />
        <KpiCard
          icon={Receipt}
          label="Payslips in Range"
          value={String(filtered.length)}
          sub="Across all statuses"
        />
      </div>

      <Section
        title="Payslip History"
        actions={
          <Select value={range} onValueChange={(v) => v && setRange(v as typeof range)}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      >
        {loading ? (
          <div className="rounded-lg border border-pp-border-light bg-card p-4 t-secondary text-pp-text-muted">
            Loading…
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-lg border border-pp-border-light bg-card p-4 t-secondary text-pp-text-muted">
            No payslips in this range yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-pp-border-light bg-card">
            <table className="w-full text-left t-table">
              <thead className="border-b border-pp-border-light bg-surface-container-low t-table-head uppercase text-pp-text-secondary">
                <tr>
                  <th className="px-3 py-2">Period</th>
                  <th className="px-3 py-2">Reference</th>
                  <th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">Deductions</th>
                  <th className="px-3 py-2 text-right">Net Salary</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Payment</th>
                  <th className="px-3 py-2 text-right">Payslip</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pp-border-light">
                {filtered.map((row) => (
                  <tr key={row.payslip_id}>
                    <td className="px-3 py-2 num text-pp-text">
                      {formatDate(row.period_start)} – {formatDate(row.period_end)}
                    </td>
                    <td className="px-3 py-2 num text-pp-text-secondary">{row.reference}</td>
                    <td className="px-3 py-2 text-right num text-pp-text-secondary">
                      {formatINR(Number(row.gross_salary))}
                    </td>
                    <td className="px-3 py-2 text-right num text-pp-text-secondary">
                      {formatINR(Number(row.total_deductions))}
                    </td>
                    <td className="px-3 py-2 text-right num font-medium text-pp-text">
                      {formatINR(Number(row.net_salary))}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-3 py-2">
                      {row.payment_status ? (
                        <StatusBadge status={row.payment_status} />
                      ) : (
                        <span className="t-meta text-pp-text-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {/* Own payslip only: the server checks ownership, so
                          this never exposes a colleague's document. */}
                      <div className="flex items-center justify-end gap-1">
                        <PayslipPrintButton payslipId={row.payslip_id} iconOnly />
                        <PayslipDownloadButton
                          payslipId={row.payslip_id}
                          fallbackName={`${row.reference}.pdf`}
                          variant="ghost"
                          iconOnly
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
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
