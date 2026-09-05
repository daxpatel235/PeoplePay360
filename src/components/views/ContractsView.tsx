"use client";

import React, { useState } from "react";
import { Plus, Search, AlertTriangle } from "lucide-react";
import { INITIAL_CONTRACTS } from "@/data/mock-data";
import { ContractItem } from "@/types";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";

export function ContractsView() {
  const { can } = useAuth();
  const canEdit = can("contract:edit");
  const [contracts, setContracts] = useState<ContractItem[]>(INITIAL_CONTRACTS);
  const [query, setQuery] = useState("");

  const filtered = contracts.filter((c) => {
    const q = query.trim().toLowerCase();
    return (
      !q ||
      c.employeeName.toLowerCase().includes(q) ||
      c.contractCode.toLowerCase().includes(q) ||
      c.role.toLowerCase().includes(q)
    );
  });

  const expiring = contracts.filter((c) => c.status === "Expiring Soon");

  const renew = (id: string) => {
    setContracts((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, endDate: "31 Mar 2027", expiryDaysRemaining: 185, status: "Active" }
          : c
      )
    );
    toast.success("Contract renewed through 31 Mar 2027");
  };

  const columns: Column<ContractItem>[] = [
    {
      key: "code",
      header: "Contract",
      render: (c) => <span className="num font-medium text-pp-text">{c.contractCode}</span>,
    },
    {
      key: "employee",
      header: "Employee",
      render: (c) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-pp-text">{c.employeeName}</div>
          <div className="truncate t-meta text-pp-text-muted">
            {c.role} · {c.department}
          </div>
        </div>
      ),
    },
    { key: "type", header: "Type", hideBelow: "lg", render: (c) => c.contractType },
    {
      key: "period",
      header: "Validity",
      hideBelow: "md",
      render: (c) => (
        <span className="num text-pp-text-secondary">
          {c.startDate} to {c.endDate}
        </span>
      ),
    },
    { key: "ctc", header: "Annual CTC", numeric: true, render: (c) => formatINR(c.ctcAnnual) },
    { key: "status", header: "Status", width: "120px", render: (c) => <StatusBadge status={c.status} /> },
    {
      key: "actions",
      header: "",
      width: "90px",
      render: (c) =>
        canEdit && c.status === "Expiring Soon" ? (
          <Button size="sm" variant="outline" className="h-7" onClick={() => renew(c.id)}>
            Renew
          </Button>
        ) : null,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Contracts"
        description="Employment agreements, terms, and renewal tracking."
        actions={
          canEdit && (
            <Button onClick={() => toast.info("Contract draft started")}>
              <Plus className="h-4 w-4" /> New Contract
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total Contracts" value={contracts.length} />
        <KpiCard
          label="Active"
          value={contracts.filter((c) => c.status === "Active").length}
          tone="success"
        />
        <KpiCard label="Expiring Soon" value={expiring.length} tone="warning" icon={AlertTriangle} />
        <KpiCard
          label="Contracted Value"
          value={formatINR(contracts.reduce((s, c) => s + c.ctcAnnual, 0))}
        />
      </div>

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search contract code, employee, or position"
            className="pl-8"
          />
        </div>
        <span className="ml-auto t-meta text-pp-text-muted">{filtered.length} records</span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(c) => c.id}
        emptyMessage="No contracts found"
      />
    </PageShell>
  );
}
