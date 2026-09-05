"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, CalendarDays } from "lucide-react";
import { PageShell, PageHeader, DataTable, StatusBadge } from "@/components/erp";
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
import { api, ApiError } from "@/lib/api";
import { toast } from "sonner";

interface TimeOffType {
  id: string;
  name: string;
  code: string;
  unit: string;
  is_paid: boolean;
}

interface TimeOffRequestRead {
  id: string;
  time_off_type_id: string;
  start_date: string;
  end_date: string;
  duration: string;
  reason: string | null;
  status: string;
  rejection_reason: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Pending",
  APPROVED: "Approved",
  REFUSED: "Declined",
  CANCELLED: "Cancelled",
};

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function MyTimeOffView() {
  const [requests, setRequests] = useState<TimeOffRequestRead[]>([]);
  const [types, setTypes] = useState<TimeOffType[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    time_off_type_id: "",
    start_date: "",
    end_date: "",
    reason: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, typeList] = await Promise.all([
        api.get<TimeOffRequestRead[]>("/me/time-off"),
        api.get<TimeOffType[]>("/me/time-off-types"),
      ]);
      setRequests(reqs);
      setTypes(typeList);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load time off.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  const typeName = (id: string) => types.find((t) => t.id === id)?.name ?? "—";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.time_off_type_id || !form.start_date || !form.end_date) {
      toast.error("Please fill in the leave type and dates.");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/me/time-off", {
        time_off_type_id: form.time_off_type_id,
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason || undefined,
      });
      toast.success("Time off request submitted.");
      setOpen(false);
      setForm({ time_off_type_id: "", start_date: "", end_date: "", reason: "" });
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to submit request.");
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<TimeOffRequestRead>[] = [
    {
      key: "type",
      header: "Leave Type",
      render: (r) => <span className="font-medium text-pp-text">{typeName(r.time_off_type_id)}</span>,
    },
    {
      key: "dates",
      header: "Dates",
      render: (r) => (
        <span className="num text-pp-text-secondary">
          {formatDate(r.start_date)}
          {r.start_date !== r.end_date ? ` – ${formatDate(r.end_date)}` : ""}
        </span>
      ),
    },
    {
      key: "duration",
      header: "Duration",
      numeric: true,
      width: "100px",
      render: (r) => <span className="num">{r.duration} days</span>,
    },
    {
      key: "reason",
      header: "Reason",
      hideBelow: "md",
      render: (r) => <span className="text-pp-text-secondary">{r.reason ?? "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      width: "120px",
      render: (r) => (
        <div>
          <StatusBadge status={STATUS_LABEL[r.status] ?? r.status} />
          {r.status === "REFUSED" && r.rejection_reason && (
            <div className="mt-1 t-meta text-pp-text-muted">{r.rejection_reason}</div>
          )}
        </div>
      ),
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="My Time Off"
        description="Submit a leave request and track its approval status."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> New Request
          </Button>
        }
      />

      <DataTable
        columns={columns}
        rows={requests}
        getRowId={(r) => r.id}
        emptyMessage={
          loading ? "Loading…" : "You haven't submitted any time off requests yet."
        }
      />

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>
              <span className="inline-flex items-center gap-2">
                <CalendarDays className="h-4 w-4" /> New Time Off Request
              </span>
            </SheetTitle>
            <SheetDescription>
              Your request goes to your assigned HR Payroll Manager for approval.
            </SheetDescription>
          </SheetHeader>

          <form id="timeoff-form" onSubmit={handleSubmit} className="space-y-4 px-4">
            <div className="space-y-1.5">
              <Label className="t-label text-pp-text">Leave Type</Label>
              <Select
                value={form.time_off_type_id || undefined}
                onValueChange={(v) => v && setForm((f) => ({ ...f, time_off_type_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a leave type" />
                </SelectTrigger>
                <SelectContent>
                  {types.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="t-label text-pp-text">Start Date</Label>
                <Input
                  type="date"
                  value={form.start_date}
                  onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="t-label text-pp-text">End Date</Label>
                <Input
                  type="date"
                  value={form.end_date}
                  onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="t-label text-pp-text">Reason (optional)</Label>
              <Textarea
                value={form.reason}
                onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="e.g. Family function"
                rows={3}
              />
            </div>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="timeoff-form" disabled={submitting}>
              {submitting ? "Submitting…" : "Submit Request"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}
