"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Clock, UserCheck, UserX, Timer } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import type { AttendanceRead, EmployeeRead, Page } from "@/types/api";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const PAGE_SIZE = 25;

/** Backend AttendanceStatus -> the label StatusBadge already styles. */
const STATUS_LABEL: Record<string, string> = {
  PRESENT: "On-time",
  LATE: "Late",
  ABSENT: "Absent",
  HALF_DAY: "Half Day",
  OVERTIME: "Overtime",
  MISSING_CHECKOUT: "Missing Checkout",
  CORRECTED: "Corrected",
};

/** "18:30:00" -> "18:30"; null stays a dash. */
function formatTime(value: string | null): string {
  if (!value) return "-";
  return value.slice(0, 5);
}

function formatHours(value: string): string {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? `${n.toFixed(1)}h` : "-";
}

interface Row {
  id: string;
  employeeId: string;
  name: string;
  avatar: string | null;
  employeeCode: string;
  department: string;
  date: string;
  checkIn: string;
  checkOut: string;
  workHours: string;
  overtime: string;
  status: string;
}

export function AttendanceView() {
  const { can } = useAuth();
  const canViewEmployees = can("employee:view");

  const [records, setRecords] = useState<AttendanceRead[]>([]);
  const [employees, setEmployees] = useState<Map<string, EmployeeRead>>(new Map());
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");

  // The employee directory is loaded once and joined client-side: the
  // attendance endpoint returns employee_id only, and this view needs the
  // name, code and department for each row.
  //
  // Guarded on employee:view because this screen is reachable with only
  // attendance:view - a user may legitimately hold one and not the other,
  // and requesting the directory without it would 403 the whole page.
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
        // Non-fatal: rows fall back to showing the raw employee id.
      }
    })();
  }, [canViewEmployees]);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Page<AttendanceRead>>("/attendance", {
        page,
        page_size: PAGE_SIZE,
        status: status === "all" ? undefined : status,
      });
      setRecords(data.items);
      setTotal(data.total);
      setTotalPages(data.total_pages);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to load attendance records."
      );
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    (async () => {
      await loadAttendance();
    })();
  }, [loadAttendance]);

  const rows: Row[] = useMemo(
    () =>
      records.map((r) => {
        const employee = employees.get(r.employee_id);
        return {
          id: r.id,
          employeeId: r.employee_id,
          // Without employee:view the directory is never fetched, so fall
          // back to the id rather than implying the record is orphaned.
          name: employee?.full_name ?? `Employee ${r.employee_id.slice(0, 8)}`,
          avatar: employee?.avatar_url ?? null,
          employeeCode: employee?.employee_code ?? "-",
          department: employee?.department ?? "-",
          date: r.date,
          checkIn: formatTime(r.check_in),
          checkOut: formatTime(r.check_out),
          workHours: formatHours(r.worked_hours),
          overtime: formatHours(r.overtime_hours),
          status: STATUS_LABEL[r.status] ?? r.status,
        };
      }),
    [records, employees]
  );

  // Search filters the loaded page: the attendance endpoint filters by
  // employee/date/status rather than free text, so this narrows what is
  // already on screen instead of claiming to search the whole table.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) || r.employeeCode.toLowerCase().includes(q)
    );
  }, [rows, query]);

  const present = records.filter((r) =>
    ["PRESENT", "LATE", "OVERTIME"].includes(r.status)
  ).length;
  const late = records.filter((r) => r.status === "LATE").length;
  const missing = records.filter((r) => r.status === "MISSING_CHECKOUT").length;
  const absent = records.filter((r) => r.status === "ABSENT").length;

  const columns: Column<Row>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (r) => (
        <div className="flex items-center gap-2">
          {r.avatar ? (
            <img src={r.avatar} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" />
          ) : (
            <div className="h-6 w-6 shrink-0 rounded-full bg-pp-surface-2" />
          )}
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">{r.name}</div>
            <div className="truncate t-meta num text-pp-text-muted">{r.employeeCode}</div>
          </div>
        </div>
      ),
    },
    { key: "date", header: "Date", numeric: true, render: (r) => r.date },
    { key: "dept", header: "Department", hideBelow: "md", render: (r) => r.department },
    { key: "in", header: "Check In", numeric: true, render: (r) => r.checkIn },
    { key: "out", header: "Check Out", numeric: true, render: (r) => r.checkOut },
    { key: "hours", header: "Worked", numeric: true, render: (r) => r.workHours },
    {
      key: "ot",
      header: "Overtime",
      numeric: true,
      hideBelow: "lg",
      render: (r) => r.overtime,
    },
    {
      key: "status",
      header: "Status",
      width: "140px",
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Attendance"
        description="Daily check-in records validated against assigned working schedules."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Present (page)" value={present} icon={UserCheck} tone="success" />
        <KpiCard label="Late Arrivals" value={late} icon={Timer} tone="warning" />
        <KpiCard label="Missing Checkout" value={missing} icon={Clock} tone="info" />
        <KpiCard label="Absent" value={absent} icon={UserX} tone="error" />
      </div>

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter this page by employee or code"
            className="pl-8"
          />
        </div>
        <Select
          value={status}
          onValueChange={(v) => {
            // Reset to the first page alongside the filter: a page-3 view of
            // the old filter is meaningless once the filter changes.
            setStatus(v ?? "all");
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[170px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="PRESENT">On-time</SelectItem>
            <SelectItem value="LATE">Late</SelectItem>
            <SelectItem value="OVERTIME">Overtime</SelectItem>
            <SelectItem value="MISSING_CHECKOUT">Missing Checkout</SelectItem>
            <SelectItem value="ABSENT">Absent</SelectItem>
            <SelectItem value="HALF_DAY">Half Day</SelectItem>
          </SelectContent>
        </Select>
        <span className="ml-auto t-meta text-pp-text-muted">
          {loading ? "Loading..." : `${total} record${total === 1 ? "" : "s"}`}
        </span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(r) => r.id}
        emptyMessage={loading ? "Loading attendance..." : "No attendance records"}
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
