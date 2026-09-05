"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type {
  EmployeeRead,
  Page,
  TimeOffAllocationRead,
  TimeOffRequestRead,
  TimeOffTypeRead,
} from "@/types/api";
import { PageShell, PageHeader, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Pending",
  APPROVED: "Approved",
  REFUSED: "Rejected",
  CANCELLED: "Cancelled",
};

/** Trims a Decimal-as-string for display: "3.00" -> "3", "0.50" -> "0.5". */
function trimAmount(value: string): string {
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : value;
}

export function TimeOffView() {
  const { can } = useAuth();
  const canApprove = can("timeoff:approve");
  const canViewEmployees = can("employee:view");
  const canViewTimeOff = can("timeoff:view");

  const [requests, setRequests] = useState<TimeOffRequestRead[]>([]);
  const [types, setTypes] = useState<TimeOffTypeRead[]>([]);
  const [employees, setEmployees] = useState<EmployeeRead[]>([]);
  const [allocations, setAllocations] = useState<TimeOffAllocationRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [deciding, setDeciding] = useState<string | null>(null);

  // Refusal needs a reason, so it goes through a dialog rather than firing
  // straight from the row the way approval does.
  const [refusing, setRefusing] = useState<TimeOffRequestRead | null>(null);
  const [refusalReason, setRefusalReason] = useState("");
  const [refusalError, setRefusalError] = useState("");

  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const loadPending = useCallback(async () => {
    if (!canApprove) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.get<TimeOffRequestRead[]>("/time-off/pending");
      setRequests(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load requests.");
    } finally {
      setLoading(false);
    }
  }, [canApprove]);

  useEffect(() => {
    (async () => {
      await loadPending();
    })();
  }, [loadPending]);

  // Reference data for the row join and the balances panel. Each call is gated
  // on its own permission; allSettled keeps one refusal from emptying the rest.
  useEffect(() => {
    (async () => {
      const [typeRes, empRes, allocRes] = await Promise.allSettled([
        canViewTimeOff
          ? api.get<TimeOffTypeRead[]>("/time-off/types")
          : Promise.reject(new Error("not permitted")),
        canViewEmployees
          ? api.get<Page<EmployeeRead>>("/employees", { page: 1, page_size: 200 })
          : Promise.reject(new Error("not permitted")),
        canViewTimeOff
          ? api.get<Page<TimeOffAllocationRead>>("/time-off/allocations", {
              page: 1,
              page_size: 200,
            })
          : Promise.reject(new Error("not permitted")),
      ]);
      if (typeRes.status === "fulfilled") setTypes(typeRes.value);
      if (empRes.status === "fulfilled") setEmployees(empRes.value.items);
      if (allocRes.status === "fulfilled") setAllocations(allocRes.value.items);
    })();
  }, [canViewTimeOff, canViewEmployees]);

  const approve = async (request: TimeOffRequestRead) => {
    setDeciding(request.id);
    try {
      await api.post(`/time-off/${request.id}/approve`);
      toast.success("Request approved. The employee has been notified.");
      await loadPending();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to approve the request.");
    } finally {
      setDeciding(null);
    }
  };

  const confirmRefusal = async () => {
    if (!refusing) return;
    if (!refusalReason.trim()) {
      // The backend requires this too; catching it here avoids a round trip.
      setRefusalError("A reason is required when refusing a request.");
      return;
    }
    setDeciding(refusing.id);
    try {
      await api.post(`/time-off/${refusing.id}/refuse`, { reason: refusalReason.trim() });
      toast.success("Request refused. The employee has been notified.");
      setRefusing(null);
      setRefusalReason("");
      await loadPending();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to refuse the request.");
    } finally {
      setDeciding(null);
    }
  };

  /** Balances rolled up per leave type across the visible allocations. */
  const balances = useMemo(() => {
    const rows = new Map<string, { type: string; allocated: number; taken: number }>();
    for (const allocation of allocations) {
      const name = typeById.get(allocation.time_off_type_id)?.name ?? "Other";
      const row = rows.get(name) ?? { type: name, allocated: 0, taken: 0 };
      row.allocated += Number(allocation.allocated_amount) || 0;
      row.taken += Number(allocation.taken_amount) || 0;
      rows.set(name, row);
    }
    return [...rows.values()].sort((a, b) => a.type.localeCompare(b.type));
  }, [allocations, typeById]);

  const columns: Column<TimeOffRequestRead>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (r) => {
        const employee = employeeById.get(r.employee_id);
        return (
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">
              {employee?.full_name ?? `Employee ${r.employee_id.slice(0, 8)}`}
            </div>
            <div className="truncate t-meta num text-pp-text-muted">
              {employee?.employee_code ?? ""}
            </div>
          </div>
        );
      },
    },
    {
      key: "type",
      header: "Leave Type",
      render: (r) => typeById.get(r.time_off_type_id)?.name ?? "-",
    },
    {
      key: "duration",
      header: "Duration",
      numeric: true,
      render: (r) => {
        const unit = typeById.get(r.time_off_type_id)?.unit === "HOURS" ? "h" : "d";
        return (
          <span className="num">
            {trimAmount(r.duration)}
            {unit}
          </span>
        );
      },
    },
    {
      key: "period",
      header: "Period",
      hideBelow: "md",
      render: (r) => (
        <span className="num text-pp-text-secondary">
          {r.start_date} to {r.end_date}
        </span>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      hideBelow: "lg",
      render: (r) => <span className="text-pp-text-secondary">{r.reason ?? "-"}</span>,
    },
    {
      key: "status",
      header: "Status",
      width: "100px",
      render: (r) => <StatusBadge status={STATUS_LABEL[r.status] ?? r.status} />,
    },
    {
      key: "actions",
      header: "",
      width: "170px",
      render: (r) =>
        canApprove && r.status === "SUBMITTED" ? (
          <div className="flex gap-1.5">
            <Button
              size="sm"
              className="h-7"
              disabled={deciding === r.id}
              onClick={() => void approve(r)}
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7"
              disabled={deciding === r.id}
              onClick={() => {
                setRefusing(r);
                setRefusalReason("");
                setRefusalError("");
              }}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null,
    },
  ];

  const totalAllocated = balances.reduce((s, b) => s + b.allocated, 0);
  const totalTaken = balances.reduce((s, b) => s + b.taken, 0);

  return (
    <PageShell>
      <PageHeader
        title="Time Off"
        description="Leave requests awaiting your decision, and organisation leave balances."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Awaiting Decision" value={requests.length} tone="warning" />
        <KpiCard label="Leave Types" value={types.length} />
        <KpiCard label="Days Allocated" value={totalAllocated} />
        <KpiCard
          label="Balance Used"
          value={totalAllocated > 0 ? `${Math.round((totalTaken / totalAllocated) * 100)}%` : "-"}
          tone="success"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-3">
          <h2 className="t-subsection text-pp-text">Approval Queue</h2>
          <DataTable
            columns={columns}
            rows={requests}
            getRowId={(r) => r.id}
            emptyMessage={
              loading
                ? "Loading requests..."
                : canApprove
                ? "No requests awaiting your decision"
                : "You do not have permission to approve time off"
            }
          />
        </div>

        <div className="space-y-3">
          <h2 className="t-subsection text-pp-text">Leave Balances</h2>
          <div className="divide-y divide-pp-border-light rounded-md border border-pp-border-light bg-card">
            {balances.length === 0 ? (
              <div className="p-6 text-center t-secondary text-pp-text-muted">
                No allocations to show
              </div>
            ) : (
              balances.map((b) => {
                const remaining = Math.max(0, b.allocated - b.taken);
                const pct = b.allocated ? Math.round((b.taken / b.allocated) * 100) : 0;
                return (
                  <div key={b.type} className="p-3">
                    <div className="flex items-center justify-between">
                      <span className="t-secondary font-medium text-pp-text">{b.type}</span>
                      <span className="t-meta num text-pp-text-secondary">
                        {b.taken} / {b.allocated || "-"}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-[#E2E8F0]">
                      <div
                        className="h-full rounded bg-pp-primary"
                        style={{ width: Math.min(100, pct) + "%" }}
                      />
                    </div>
                    <div className="mt-1 t-meta text-pp-text-muted">
                      {remaining} remaining
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <Dialog
        open={refusing !== null}
        onOpenChange={(open) => {
          if (!open) setRefusing(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Refuse Request</DialogTitle>
            <DialogDescription>
              The reason is recorded on the request and sent to the employee.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label className="t-label text-pp-text">Reason</Label>
            <Textarea
              value={refusalReason}
              onChange={(e) => {
                setRefusalReason(e.target.value);
                setRefusalError("");
              }}
              placeholder="Explain why this request cannot be approved"
            />
            {refusalError && <p className="t-meta text-pp-error">{refusalError}</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRefusing(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={deciding !== null}
              onClick={() => void confirmRefusal()}
            >
              {deciding !== null ? "Refusing..." : "Refuse Request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
