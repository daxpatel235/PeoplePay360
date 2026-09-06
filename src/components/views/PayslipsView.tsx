"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, Eye, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import {
  PayslipDownloadButton,
  PayslipPrintButton,
} from "@/components/payroll/PayslipDownloadButton";
import { useAuth } from "@/context/AuthContext";
import type { EmployeeRead, Page, PayslipRead } from "@/types/api";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatINR } from "@/lib/utils";

const PAGE_SIZE = 25;

const PAYSLIP_STATUSES = ["DRAFT", "COMPUTED", "VALIDATED", "PAID", "CANCELLED"] as const;

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  COMPUTED: "Computed",
  VALIDATED: "Validated",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

/** Deduction-style categories are shown as negatives in the breakdown. */
const NEGATIVE_CATEGORIES = new Set(["DEDUCTION", "CONTRIBUTION"]);

export function PayslipsView() {
  const searchParams = useSearchParams();
  const payrunFilter = searchParams.get("payrun");
  const { can } = useAuth();
  const canViewEmployees = can("employee:view");

  const [payslips, setPayslips] = useState<PayslipRead[]>([]);
  const [employees, setEmployees] = useState<Map<string, EmployeeRead>>(new Map());
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<PayslipRead | null>(null);
  const [exporting, setExporting] = useState(false);

  // The payrun filter comes from the URL and can change under us (arriving
  // from a Payrun's "View payslips"). Pairing the page with the filter it
  // was chosen for resets pagination on navigation without an effect: a
  // page-3 offset into a different payrun would request rows that aren't there.
  const [pageState, setPageState] = useState({ page: 1, forPayrun: payrunFilter });
  const page = pageState.forPayrun === payrunFilter ? pageState.page : 1;
  const setPage = (next: number) => setPageState({ page: next, forPayrun: payrunFilter });

  // Guarded on employee:view: this screen is reachable with payslip:view
  // alone, and requesting the directory without it would 403 the page.
  useEffect(() => {
    if (!canViewEmployees) return;
    (async () => {
      try {
        const data = await api.get<Page<EmployeeRead>>("/employees", {
          page: 1,
          page_size: 200,
        });
        setEmployees(new Map(data.items.map((e) => [e.id, e])));
      } catch {
        // Non-fatal: rows fall back to the payslip reference alone.
      }
    })();
  }, [canViewEmployees]);

  const loadPayslips = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Page<PayslipRead>>("/payslips", {
        page,
        page_size: PAGE_SIZE,
        status: statusFilter === "all" ? undefined : statusFilter,
        payrun_id: payrunFilter ?? undefined,
      });
      setPayslips(data.items);
      setTotal(data.total);
      setTotalPages(data.total_pages);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load payslips.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, payrunFilter]);

  useEffect(() => {
    (async () => {
      await loadPayslips();
    })();
  }, [loadPayslips]);

  /**
   * Exports every payslip matching the current status/payrun filters - not
   * just the page on screen. The free-text `query` box is deliberately not
   * sent: it filters the loaded page client-side and has no server-side
   * equivalent on this endpoint, so including it would silently export a
   * different set than the button implies.
   */
  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await api.download("/payslips/export.csv", "payslips.csv", {
        status: statusFilter === "all" ? undefined : statusFilter,
        payrun_id: payrunFilter ?? undefined,
      });
      toast.success("Payslip CSV downloaded.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not export payslips.");
    } finally {
      setExporting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return payslips;
    return payslips.filter((s) => {
      const employee = employees.get(s.employee_id);
      return (
        s.reference.toLowerCase().includes(q) ||
        (employee?.full_name.toLowerCase().includes(q) ?? false) ||
        (employee?.employee_code.toLowerCase().includes(q) ?? false)
      );
    });
  }, [payslips, query, employees]);

  const columns: Column<PayslipRead>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (s) => {
        const employee = employees.get(s.employee_id);
        return (
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">
              {employee?.full_name ?? `Employee ${s.employee_id.slice(0, 8)}`}
            </div>
            <div className="truncate t-meta num text-pp-text-muted">{s.reference}</div>
          </div>
        );
      },
    },
    {
      key: "period",
      header: "Period",
      hideBelow: "md",
      render: (s) => (
        <span className="num text-pp-text-secondary">
          {s.period_start} to {s.period_end}
        </span>
      ),
    },
    {
      key: "worked",
      header: "Worked Days",
      numeric: true,
      hideBelow: "lg",
      render: (s) => `${Number(s.worked_days)} / ${Number(s.working_days)}`,
    },
    {
      key: "gross",
      header: "Gross",
      numeric: true,
      render: (s) => formatINR(Number(s.gross_salary) || 0),
    },
    {
      key: "deductions",
      header: "Deductions",
      numeric: true,
      hideBelow: "md",
      render: (s) => formatINR(Number(s.total_deductions) || 0),
    },
    {
      key: "net",
      header: "Net Pay",
      numeric: true,
      render: (s) => (
        <span className="font-medium">{formatINR(Number(s.net_salary) || 0)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (s) => <StatusBadge status={STATUS_LABEL[s.status] ?? s.status} />,
    },
    {
      key: "actions",
      header: "",
      width: "190px",
      render: (s) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7"
            onClick={() => setActive(s)}
            aria-label="View payslip"
            title="View the rule-by-rule breakdown"
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <PayslipPrintButton payslipId={s.id} iconOnly className="h-7" />
          <PayslipDownloadButton
            payslipId={s.id}
            fallbackName={`${s.reference}.pdf`}
            variant="ghost"
            iconOnly
            className="h-7"
          />
        </div>
      ),
    },
  ];

  const activeEmployee = active ? employees.get(active.employee_id) : undefined;

  return (
    <PageShell>
      <PageHeader
        title="Payslips"
        description={
          payrunFilter
            ? "Payslips generated by the selected payrun."
            : "Individual salary statements with their full rule-by-rule breakdown."
        }
      />

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter this page by employee or reference"
            className="pl-8"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            // Reset to the first page alongside the filter.
            setStatusFilter(v ?? "all");
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {PAYSLIP_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="ml-auto t-meta text-pp-text-muted">
          {loading ? "Loading..." : `${total} payslip${total === 1 ? "" : "s"}`}
        </span>
        <Button
          size="sm"
          variant="outline"
          onClick={handleExportCsv}
          disabled={exporting || total === 0}
          title="Export every payslip matching the current filters as CSV"
        >
          {exporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileSpreadsheet className="h-3.5 w-3.5" />
          )}
          <span className="ml-1.5">Export CSV</span>
        </Button>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(s) => s.id}
        emptyMessage={
          loading ? "Loading payslips..." : "No payslips yet - compute a payrun to generate them"
        }
      />

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="t-meta text-pp-text-muted">
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage(Math.max(1, page - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => setPage(Math.min(totalPages, page + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <Dialog open={active !== null} onOpenChange={(open) => !open && setActive(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {activeEmployee?.full_name ?? "Payslip"}
              <span className="ml-2 t-meta num font-normal text-pp-text-muted">
                {active?.reference}
              </span>
            </DialogTitle>
          </DialogHeader>

          {active && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-md border border-pp-border-light p-3">
                <Detail label="Period" value={`${active.period_start} to ${active.period_end}`} />
                <Detail
                  label="Worked Days"
                  value={`${Number(active.worked_days)} of ${Number(active.working_days)}`}
                />
                <Detail label="Leave Days" value={String(Number(active.leave_days))} />
                <Detail
                  label="Overtime Hours"
                  value={String(Number(active.overtime_hours))}
                />
              </div>

              {/*
                Rendered straight from the payslip's own lines: each row is a
                salary rule the engine actually evaluated, with the rule name
                and code snapshotted at computation time.
              */}
              <div className="rounded-md border border-pp-border-light">
                <div className="border-b border-pp-border-light px-3 py-2 t-label text-pp-text">
                  Salary Computation
                </div>
                <div className="divide-y divide-pp-border-light">
                  {active.lines.map((line) => {
                    const amount = Number(line.amount) || 0;
                    const negative = NEGATIVE_CATEGORIES.has(line.category);
                    return (
                      <div
                        key={line.id}
                        className="flex items-baseline justify-between gap-3 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate t-body text-pp-text">
                            {line.rule_name_snapshot}
                          </div>
                          <div className="truncate t-meta num text-pp-text-muted">
                            {line.rule_code_snapshot} · {line.category}
                          </div>
                        </div>
                        <span
                          className={
                            negative
                              ? "num shrink-0 text-pp-error"
                              : "num shrink-0 text-pp-text"
                          }
                        >
                          {negative ? "-" : ""}
                          {formatINR(Math.abs(amount))}
                        </span>
                      </div>
                    );
                  })}
                  {active.lines.length === 0 && (
                    <div className="px-3 py-4 t-secondary text-pp-text-muted">
                      No computed lines on this payslip.
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1 rounded-md bg-pp-surface-2 p-3">
                <SummaryRow label="Gross" value={Number(active.gross_salary) || 0} />
                <SummaryRow
                  label="Total Deductions"
                  value={-(Number(active.total_deductions) || 0)}
                />
                <div className="flex items-baseline justify-between border-t border-pp-border-light pt-2">
                  <span className="t-label text-pp-text">Net Pay</span>
                  <span className="num text-base font-semibold text-pp-text">
                    {formatINR(Number(active.net_salary) || 0)}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-pp-border-light pt-3">
                <PayslipPrintButton payslipId={active.id} variant="outline" />
                <PayslipDownloadButton
                  payslipId={active.id}
                  fallbackName={`${active.reference}.pdf`}
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="t-meta text-pp-text-muted">{label}</div>
      <div className="t-body num text-pp-text">{value}</div>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="t-secondary text-pp-text-secondary">{label}</span>
      <span className="num text-pp-text">
        {value < 0 ? "-" : ""}
        {formatINR(Math.abs(value))}
      </span>
    </div>
  );
}
