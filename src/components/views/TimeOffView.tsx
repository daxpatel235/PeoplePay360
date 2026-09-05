"use client";

import React, { useState } from "react";
import { Plus, Check, X } from "lucide-react";
import { INITIAL_AUTHORIZATIONS } from "@/data/mock-data";
import { PendingAuthorization } from "@/types";
import { PageShell, PageHeader, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

const LEAVE_BALANCES = [
  { type: "Paid Time Off", allocated: 24, used: 11 },
  { type: "Sick Leave", allocated: 12, used: 4 },
  { type: "Casual Leave", allocated: 8, used: 3 },
  { type: "Unpaid Leave", allocated: 0, used: 1 },
];

export function TimeOffView() {
  const { can } = useAuth();
  const canApprove = can("timeoff:approve");
  const [requests, setRequests] = useState<PendingAuthorization[]>(INITIAL_AUTHORIZATIONS);

  const decide = (id: string, approved: boolean) => {
    setRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: approved ? "approved" : "rejected" } : r))
    );
    toast.success(approved ? "Leave approved" : "Leave rejected");
  };

  const pending = requests.filter((r) => r.status === "pending").length;
  const approved = requests.filter((r) => r.status === "approved").length;

  const columns: Column<PendingAuthorization>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-pp-text">{r.employeeName}</div>
          <div className="truncate t-meta num text-pp-text-muted">{r.employeeId}</div>
        </div>
      ),
    },
    { key: "type", header: "Leave Type", render: (r) => r.type },
    { key: "days", header: "Duration", numeric: true, render: (r) => r.daysOrTerm },
    {
      key: "reason",
      header: "Period / Reason",
      hideBelow: "lg",
      render: (r) => <span className="text-pp-text-secondary">{r.periodOrReason}</span>,
    },
    { key: "date", header: "Requested", hideBelow: "md", render: (r) => <span className="num">{r.date}</span> },
    {
      key: "status",
      header: "Status",
      width: "100px",
      render: (r) => (
        <StatusBadge
          status={r.status === "pending" ? "Pending" : r.status === "approved" ? "Approved" : "Rejected"}
        />
      ),
    },
    {
      key: "actions",
      header: "",
      width: "170px",
      render: (r) =>
        canApprove && r.status === "pending" ? (
          <div className="flex gap-1.5">
            <Button size="sm" className="h-7" onClick={() => decide(r.id, true)}>
              <Check className="h-3.5 w-3.5" /> Approve
            </Button>
            <Button size="sm" variant="outline" className="h-7" onClick={() => decide(r.id, false)}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Time Off"
        description="Leave requests, approvals, and balance tracking."
        actions={
          <Button onClick={() => toast.info("Leave request form opened")}>
            <Plus className="h-4 w-4" /> New Request
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Pending Requests" value={pending} tone="warning" />
        <KpiCard label="Approved" value={approved} tone="success" />
        <KpiCard label="Employees Out Today" value={7} />
        <KpiCard label="Avg Balance Used" value="46%" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-3">
          <h2 className="t-subsection text-pp-text">Leave Requests</h2>
          <DataTable
            columns={columns}
            rows={requests}
            getRowId={(r) => r.id}
            emptyMessage="No leave requests"
          />
        </div>

        <div className="space-y-3">
          <h2 className="t-subsection text-pp-text">Leave Balances</h2>
          <div className="divide-y divide-pp-border-light rounded-md border border-pp-border-light bg-card">
            {LEAVE_BALANCES.map((b) => {
              const remaining = Math.max(0, b.allocated - b.used);
              const pct = b.allocated ? Math.round((b.used / b.allocated) * 100) : 0;
              return (
                <div key={b.type} className="p-3">
                  <div className="flex items-center justify-between">
                    <span className="t-secondary font-medium text-pp-text">{b.type}</span>
                    <span className="t-meta num text-pp-text-secondary">
                      {b.used} / {b.allocated || "-"}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-[#EFEFEF]">
                    <div
                      className="h-full rounded bg-pp-primary"
                      style={{ width: Math.min(100, pct) + "%" }}
                    />
                  </div>
                  <div className="mt-1 t-meta text-pp-text-muted">{remaining} days remaining</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
