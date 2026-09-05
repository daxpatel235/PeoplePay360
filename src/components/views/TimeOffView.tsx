"use client";

import React, { useState } from "react";
import { Plus, Check, X } from "lucide-react";
import { INITIAL_AUTHORIZATIONS } from "@/data/mock-data";
import { PendingAuthorization } from "@/types";
import { PageShell, PageHeader, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

const LEAVE_BALANCES = [
  { type: "Paid Time Off", allocated: 24, used: 11 },
  { type: "Sick Leave", allocated: 12, used: 4 },
  { type: "Casual Leave", allocated: 8, used: 3 },
  { type: "Unpaid Leave", allocated: 0, used: 1 },
];

const LEAVE_TYPES: PendingAuthorization["type"][] = [
  "Paid Leave",
  "Sick Leave",
  "Contract Renewal",
  "Arrear Payout",
];

const EMPTY_DRAFT = {
  type: "Paid Leave" as PendingAuthorization["type"],
  startDate: "",
  endDate: "",
  reason: "",
};

function daysBetween(start: string, end: string) {
  const s = new Date(start);
  const e = new Date(end);
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return diff > 0 ? diff : 0;
}

export function TimeOffView() {
  const { can, user } = useAuth();
  const canApprove = can("timeoff:approve");
  const [requests, setRequests] = useState<PendingAuthorization[]>(INITIAL_AUTHORIZATIONS);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const decide = (id: string, approved: boolean) => {
    setRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: approved ? "approved" : "rejected" } : r))
    );
    toast.success(approved ? "Leave approved" : "Leave rejected");
  };

  const openSheet = () => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setIsOpen(true);
  };

  const submit = () => {
    const nextErrors: Record<string, string> = {};
    if (!draft.startDate) nextErrors.startDate = "Start date is required";
    if (!draft.endDate) nextErrors.endDate = "End date is required";
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate)
      nextErrors.endDate = "End date must be after the start date";
    if (!draft.reason.trim()) nextErrors.reason = "Provide a reason for the request";

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const days = daysBetween(draft.startDate, draft.endDate);
    const request: PendingAuthorization = {
      id: `AUTH-${Date.now()}`,
      employeeId: user?.employeeId ?? "SELF",
      employeeName: user?.name ?? "You",
      role: user?.title ?? "Employee",
      type: draft.type,
      daysOrTerm: `${days} day${days === 1 ? "" : "s"}`,
      periodOrReason: `${draft.startDate} to ${draft.endDate} · ${draft.reason.trim()}`,
      date: new Date().toISOString().slice(0, 10),
      status: "pending",
    };

    setRequests((prev) => [request, ...prev]);
    setIsOpen(false);
    toast.success("Leave request submitted");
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
          <Button onClick={openSheet}>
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
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-[#E2E8F0]">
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

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>New Leave Request</SheetTitle>
            <SheetDescription>Submit a time off request for approval.</SheetDescription>
          </SheetHeader>

          <form
            id="leave-request-form"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="space-y-3 px-4"
          >
            <Field label="Leave Type">
              <Select
                value={draft.type}
                onValueChange={(v) =>
                  v && setDraft((d) => ({ ...d, type: v as PendingAuthorization["type"] }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LEAVE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start Date" error={errors.startDate}>
                <Input
                  value={draft.startDate}
                  onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
                  type="date"
                />
              </Field>
              <Field label="End Date" error={errors.endDate}>
                <Input
                  value={draft.endDate}
                  onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                  type="date"
                />
              </Field>
            </div>
            <Field label="Reason" error={errors.reason}>
              <Textarea
                value={draft.reason}
                onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))}
                placeholder="Briefly describe the reason for this request"
              />
            </Field>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="leave-request-form">
              Submit Request
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="t-label text-pp-text">{label}</Label>
      {children}
      {error && <p className="t-meta text-pp-error">{error}</p>}
    </div>
  );
}
