"use client";

import React, { useState } from "react";
import { Search, Clock, UserCheck, UserX, Timer } from "lucide-react";
import { INITIAL_EMPLOYEES, INITIAL_WORKING_SCHEDULES } from "@/data/mock-data";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface Row {
  id: string;
  name: string;
  avatar: string;
  department: string;
  schedule: string;
  checkIn: string;
  checkOut: string;
  workHours: number;
  status: string;
}

function buildRows(): Row[] {
  return INITIAL_EMPLOYEES.map((e, i) => {
    const schedule = INITIAL_WORKING_SCHEDULES.find((s) => s.id === e.workingScheduleId);
    const onLeave = e.status === "On Leave";
    const inactive = e.status === "Inactive";
    const late = !onLeave && !inactive && i % 5 === 2;
    const checkIn = onLeave || inactive ? "-" : late ? "10:12" : "09:2" + (i % 9);
    const checkOut = onLeave || inactive ? "-" : "18:3" + (i % 6);
    return {
      id: e.id,
      name: e.name,
      avatar: e.avatar,
      department: e.department,
      schedule: schedule?.name ?? "Standard Day Shift",
      checkIn,
      checkOut,
      workHours: onLeave || inactive ? 0 : late ? 7.4 : 8.2,
      status: inactive ? "Absent" : onLeave ? "Leave" : late ? "Late" : "On-time",
    };
  });
}

export function AttendanceView() {
  const [rows] = useState<Row[]>(buildRows);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");

  const filtered = rows.filter((r) => {
    const q = query.trim().toLowerCase();
    const matchQ = !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q);
    return matchQ && (status === "all" || r.status === status);
  });

  const present = rows.filter((r) => r.status === "On-time" || r.status === "Late").length;
  const late = rows.filter((r) => r.status === "Late").length;
  const leave = rows.filter((r) => r.status === "Leave").length;
  const absent = rows.filter((r) => r.status === "Absent").length;

  const columns: Column<Row>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (r) => (
        <div className="flex items-center gap-2">
          <img src={r.avatar} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" />
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">{r.name}</div>
            <div className="truncate t-meta num text-pp-text-muted">{r.id}</div>
          </div>
        </div>
      ),
    },
    { key: "dept", header: "Department", hideBelow: "md", render: (r) => r.department },
    { key: "schedule", header: "Schedule", hideBelow: "lg", render: (r) => r.schedule },
    { key: "in", header: "Check In", numeric: true, render: (r) => r.checkIn },
    { key: "out", header: "Check Out", numeric: true, render: (r) => r.checkOut },
    {
      key: "hours",
      header: "Work Hours",
      numeric: true,
      render: (r) => (r.workHours ? r.workHours.toFixed(1) + "h" : "-"),
    },
    { key: "status", header: "Status", width: "100px", render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Attendance"
        description="Daily check-in records validated against assigned working schedules."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Present Today" value={present} icon={UserCheck} tone="success" />
        <KpiCard label="Late Arrivals" value={late} icon={Timer} tone="warning" />
        <KpiCard label="On Leave" value={leave} icon={Clock} tone="info" />
        <KpiCard label="Absent" value={absent} icon={UserX} tone="error" />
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
        <Select value={status} onValueChange={(v) => setStatus(v ?? "all")}>
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="On-time">On-time</SelectItem>
            <SelectItem value="Late">Late</SelectItem>
            <SelectItem value="Leave">Leave</SelectItem>
            <SelectItem value="Absent">Absent</SelectItem>
          </SelectContent>
        </Select>
        <span className="ml-auto t-meta text-pp-text-muted">{filtered.length} records</span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(r) => r.id}
        emptyMessage="No attendance records"
      />
    </PageShell>
  );
}
