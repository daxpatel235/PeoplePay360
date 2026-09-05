"use client";

import React, { useState } from "react";
import { Search, Send, Banknote } from "lucide-react";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";

interface PaymentRow {
  id: string;
  employeeId: string;
  employeeName: string;
  bankAccount: string;
  ifsc: string;
  amount: number;
  status: string;
}

function buildPayments(): PaymentRow[] {
  return INITIAL_EMPLOYEES.filter((e) => e.status !== "Inactive").map((e, i) => ({
    id: "PAY-" + e.id,
    employeeId: e.id,
    employeeName: e.name,
    bankAccount: e.bankAccount,
    ifsc: e.ifsc,
    amount: Math.round(e.ctcAnnual / 12 - e.baseWage * 0.16),
    status: i % 4 === 0 ? "Pending" : "Paid",
  }));
}

export function PaymentsView() {
  const { can } = useAuth();
  const canDisburse = can("payment:disburse");
  const [payments, setPayments] = useState<PaymentRow[]>(buildPayments);
  const [query, setQuery] = useState("");

  const filtered = payments.filter((p) => {
    const q = query.trim().toLowerCase();
    return !q || p.employeeName.toLowerCase().includes(q) || p.employeeId.toLowerCase().includes(q);
  });

  const pending = payments.filter((p) => p.status === "Pending");
  const paidTotal = payments.filter((p) => p.status === "Paid").reduce((s, p) => s + p.amount, 0);
  const pendingTotal = pending.reduce((s, p) => s + p.amount, 0);

  const disburseAll = () => {
    setPayments((prev) => prev.map((p) => ({ ...p, status: "Paid" })));
    toast.success("Disbursement batch submitted to bank");
  };

  const columns: Column<PaymentRow>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (p) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-pp-text">{p.employeeName}</div>
          <div className="truncate t-meta num text-pp-text-muted">{p.employeeId}</div>
        </div>
      ),
    },
    { key: "account", header: "Bank Account", hideBelow: "md", render: (p) => <span className="num">{p.bankAccount}</span> },
    { key: "ifsc", header: "IFSC", hideBelow: "lg", render: (p) => <span className="num">{p.ifsc}</span> },
    { key: "amount", header: "Net Amount", numeric: true, render: (p) => formatINR(p.amount) },
    { key: "status", header: "Status", width: "100px", render: (p) => <StatusBadge status={p.status} /> },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Payments"
        description="Bank disbursement batches generated from approved payruns."
        actions={
          canDisburse &&
          pending.length > 0 && (
            <Button onClick={disburseAll}>
              <Send className="h-4 w-4" /> Disburse {pending.length} Payments
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total Payments" value={payments.length} icon={Banknote} />
        <KpiCard label="Paid" value={formatINR(paidTotal)} tone="success" />
        <KpiCard label="Pending" value={formatINR(pendingTotal)} tone="warning" />
        <KpiCard label="Awaiting Release" value={pending.length} />
      </div>

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search employee or ID"
            className="pl-8"
          />
        </div>
        <span className="ml-auto t-meta text-pp-text-muted">{filtered.length} records</span>
      </Toolbar>

      <DataTable columns={columns} rows={filtered} getRowId={(p) => p.id} emptyMessage="No payments found" />
    </PageShell>
  );
}
