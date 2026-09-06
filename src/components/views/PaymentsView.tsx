"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Banknote, Upload } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { EmployeeRead, Page, PaymentRead } from "@/types/api";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImportPaymentsModal } from "./ImportPaymentsModal";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { formatINR } from "@/lib/utils";

const PAGE_SIZE = 25;

const PAYMENT_STATUSES = ["PENDING", "PROCESSING", "PAID", "FAILED"] as const;

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending",
  PROCESSING: "Processing",
  PAID: "Paid",
  FAILED: "Failed",
};

export function PaymentsView() {
  const { can } = useAuth();
  const canDisburse = can("payment:disburse");
  const canViewEmployees = can("employee:view");

  const [payments, setPayments] = useState<PaymentRead[]>([]);
  const [employees, setEmployees] = useState<Map<string, EmployeeRead>>(new Map());
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Guarded on employee:view: this screen is reachable with payment:view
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
        // Non-fatal: rows show the raw employee id instead of a name.
      }
    })();
  }, [canViewEmployees]);

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Page<PaymentRead>>("/payments", {
        page,
        page_size: PAGE_SIZE,
        status: statusFilter === "all" ? undefined : statusFilter,
      });
      setPayments(data.items);
      setTotal(data.total);
      setTotalPages(data.total_pages);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load payments.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    (async () => {
      await loadPayments();
    })();
  }, [loadPayments]);

  /**
   * Records that a payment actually settled. The backend deliberately does
   * not let the amount change - only the settlement outcome - because a
   * payment must always match the payslip that produced it.
   */
  const markSettled = async (payment: PaymentRead) => {
    setUpdatingId(payment.id);
    try {
      await api.patch<PaymentRead>(`/payments/${payment.id}`, { status: "PAID" });
      toast.success("Payment marked as settled.");
      await loadPayments();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update payment.");
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter((p) => {
      const employee = employees.get(p.employee_id);
      return (
        (employee?.full_name.toLowerCase().includes(q) ?? false) ||
        (employee?.employee_code.toLowerCase().includes(q) ?? false) ||
        (p.transaction_reference?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [payments, query, employees]);

  const settledTotal = payments
    .filter((p) => p.status === "PAID")
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const inFlight = payments.filter((p) => p.status !== "PAID" && p.status !== "FAILED");
  const inFlightTotal = inFlight.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const columns: Column<PaymentRead>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (p) => {
        const employee = employees.get(p.employee_id);
        return (
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">
              {employee?.full_name ?? `Employee ${p.employee_id.slice(0, 8)}`}
            </div>
            <div className="truncate t-meta num text-pp-text-muted">
              {employee?.employee_code ?? "-"}
            </div>
          </div>
        );
      },
    },
    {
      key: "account",
      header: "Bank Account",
      hideBelow: "md",
      render: (p) => {
        const employee = employees.get(p.employee_id);
        return <span className="num">{employee?.bank_account_number ?? "-"}</span>;
      },
    },
    {
      key: "ref",
      header: "Reference",
      hideBelow: "lg",
      render: (p) => <span className="num">{p.transaction_reference ?? "-"}</span>,
    },
    {
      key: "date",
      header: "Date",
      numeric: true,
      hideBelow: "md",
      render: (p) => p.payment_date ?? "-",
    },
    {
      key: "amount",
      header: "Net Amount",
      numeric: true,
      render: (p) => formatINR(Number(p.amount) || 0),
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (p) => <StatusBadge status={STATUS_LABEL[p.status] ?? p.status} />,
    },
    {
      key: "actions",
      header: "",
      width: "110px",
      render: (p) =>
        canDisburse && p.status === "PROCESSING" ? (
          <Button
            size="sm"
            variant="outline"
            className="h-7"
            disabled={updatingId === p.id}
            onClick={() => void markSettled(p)}
          >
            {updatingId === p.id ? "Saving..." : "Mark Settled"}
          </Button>
        ) : null,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Payments"
        description="Disbursement records generated when a payrun is marked paid."
        actions={
          canDisburse ? (
            <Button
              size="sm"
              onClick={() => setImportModalOpen(true)}
              className="gap-1.5"
            >
              <Upload className="h-4 w-4" />
              Import CSV
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total Payments" value={total} icon={Banknote} />
        <KpiCard label="Settled (page)" value={formatINR(settledTotal)} tone="success" />
        <KpiCard label="In Flight (page)" value={formatINR(inFlightTotal)} tone="warning" />
        <KpiCard label="Awaiting Settlement" value={inFlight.length} />
      </div>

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
            {PAYMENT_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="ml-auto t-meta text-pp-text-muted">
          {loading ? "Loading..." : `${total} record${total === 1 ? "" : "s"}`}
        </span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(p) => p.id}
        emptyMessage={
          loading
            ? "Loading payments..."
            : "No payments yet - mark a validated payrun as paid to create them"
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
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <ImportPaymentsModal
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        onSuccess={() => void loadPayments()}
      />
    </PageShell>
  );
}
