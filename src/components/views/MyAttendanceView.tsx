"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, LogIn, LogOut, CalendarCheck, Timer } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { AttendanceRead, Page } from "@/types/api";
import {
  PageShell,
  PageHeader,
  Toolbar,
  DataTable,
  StatusBadge,
  KpiCard,
} from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const PAGE_SIZE = 25;

const RANGE_OPTIONS = [
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
  { value: "ytd", label: "This year" },
  { value: "all", label: "All time" },
] as const;

type RangeValue = (typeof RANGE_OPTIONS)[number]["value"];

const RANGE_LABEL: Record<RangeValue, string> = {
  month: "This month",
  quarter: "This quarter",
  ytd: "This year",
  all: "All time",
};

/** Inclusive `date_from` for a range, or undefined for "all time". */
function rangeStart(range: RangeValue): string | undefined {
  const now = new Date();
  switch (range) {
    case "month":
      return new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString("en-CA");
    case "quarter": {
      const firstMonthOfQuarter = Math.floor(now.getMonth() / 3) * 3;
      return new Date(now.getFullYear(), firstMonthOfQuarter, 1).toLocaleDateString("en-CA");
    }
    case "ytd":
      return new Date(now.getFullYear(), 0, 1).toLocaleDateString("en-CA");
    case "all":
      return undefined;
  }
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** `HH:MM:SS` from the API rendered as `HH:MM`; em dash when absent. */
function formatTime(value: string | null): string {
  if (!value) return "—";
  return value.slice(0, 5);
}

function formatHours(value: string | number | null): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "—";
  return `${n.toFixed(2)} h`;
}

function todayISO(): string {
  return new Date().toLocaleDateString("en-CA");
}

/**
 * An employee's own attendance.
 *
 * Deliberately separate from AttendanceView: that screen is the HR roster and
 * reads `/attendance`, which requires the `attendance:read` permission that
 * self-service roles do not hold. Pointing a User at it produced a hard 403
 * ("Missing required permission(s): attendance:read") on page load. This view
 * reads `/me/attendance` instead, which is gated on `own:attendance:read` and
 * scopes the rows to the caller's own employee record server-side.
 */
export function MyAttendanceView() {
  const [records, setRecords] = useState<AttendanceRead[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  // "This year" rather than "This month": attendance is posted in batches, so
  // early in a month - or any time the latest records predate today - a
  // month-scoped default opens on an empty table and reads as a broken page.
  // A year-wide default always lands on data if the employee has any.
  const [range, setRange] = useState<RangeValue>("ytd");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Page<AttendanceRead>>("/me/attendance", {
        page,
        page_size: PAGE_SIZE,
        date_from: rangeStart(range),
      });
      setRecords(data.items);
      setTotal(data.total);
      setTotalPages(data.total_pages);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to load your attendance."
      );
    } finally {
      setLoading(false);
    }
  }, [page, range]);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  const today = todayISO();
  const todayRecord = useMemo(
    () => records.find((r) => r.date === today) ?? null,
    [records, today]
  );

  // Check-in is offered only when today has no record at all, and check-out
  // only after an arrival is on file: the server rejects a second check-in and
  // a check-out with no check-in, so hiding the buttons keeps the UI honest
  // rather than inviting a 409/404.
  const canCheckIn = !todayRecord;
  const canCheckOut = Boolean(todayRecord?.check_in && !todayRecord?.check_out);

  const punch = async (kind: "check-in" | "check-out") => {
    setSubmitting(true);
    try {
      await api.post<AttendanceRead>(`/me/attendance/${kind}`);
      toast.success(kind === "check-in" ? "Checked in." : "Checked out.");
      // Land back on page 1: a fresh punch belongs to the newest period, and
      // staying on a deeper page would hide the row the user just created.
      setPage(1);
      await load();
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : `Failed to ${kind === "check-in" ? "check in" : "check out"}.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const presentDays = records.filter((r) => r.status === "PRESENT").length;
  const totalWorked = records.reduce((sum, r) => sum + (Number(r.worked_hours) || 0), 0);
  const totalOvertime = records.reduce(
    (sum, r) => sum + (Number(r.overtime_hours) || 0),
    0
  );

  const columns: Column<AttendanceRead>[] = [
    {
      key: "date",
      header: "Date",
      render: (r) => <span className="font-medium text-pp-text">{formatDate(r.date)}</span>,
    },
    {
      key: "check_in",
      header: "Check In",
      numeric: true,
      render: (r) => <span className="num">{formatTime(r.check_in)}</span>,
    },
    {
      key: "check_out",
      header: "Check Out",
      numeric: true,
      render: (r) => <span className="num">{formatTime(r.check_out)}</span>,
    },
    {
      key: "worked",
      header: "Worked",
      numeric: true,
      hideBelow: "md",
      render: (r) => <span className="num">{formatHours(r.worked_hours)}</span>,
    },
    {
      key: "expected",
      header: "Expected",
      numeric: true,
      hideBelow: "lg",
      render: (r) => <span className="num">{formatHours(r.expected_hours)}</span>,
    },
    {
      key: "overtime",
      header: "Overtime",
      numeric: true,
      hideBelow: "lg",
      render: (r) => <span className="num">{formatHours(r.overtime_hours)}</span>,
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="My Attendance"
        description="Your own check-in history, worked hours and overtime."
        actions={
          <div className="flex gap-2">
            {canCheckIn && (
              <Button
                size="sm"
                disabled={submitting}
                onClick={() => void punch("check-in")}
                className="gap-1.5"
              >
                <LogIn className="h-4 w-4" />
                Check In
              </Button>
            )}
            {canCheckOut && (
              <Button
                size="sm"
                variant="outline"
                disabled={submitting}
                onClick={() => void punch("check-out")}
                className="gap-1.5"
              >
                <LogOut className="h-4 w-4" />
                Check Out
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Records" value={total} icon={CalendarCheck} />
        <KpiCard label="Present (page)" value={presentDays} tone="success" />
        <KpiCard label="Worked (page)" value={formatHours(totalWorked)} icon={Clock} />
        <KpiCard
          label="Overtime (page)"
          value={formatHours(totalOvertime)}
          icon={Timer}
          tone={totalOvertime > 0 ? "warning" : "default"}
        />
      </div>

      <Toolbar>
        <Select
          value={range}
          onValueChange={(v) => {
            setRange((v as RangeValue) ?? "month");
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Period" />
          </SelectTrigger>
          <SelectContent>
            {RANGE_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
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
        rows={records}
        getRowId={(r) => r.id}
        emptyMessage={
          loading
            ? "Loading your attendance..."
            : range === "all"
            ? "No attendance records yet"
            : // Naming the active filter matters: an empty table with records
              // sitting just outside the window is indistinguishable from a
              // failed load unless the UI says which period it is showing.
              `No attendance records in ${RANGE_LABEL[range].toLowerCase()} - try a wider period`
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
    </PageShell>
  );
}
