"use client";

import React, { useState } from "react";
import { Plus, Search } from "lucide-react";
import { INITIAL_WORKING_SCHEDULES } from "@/data/mock-data";
import { WorkingSchedule, WorkingScheduleType } from "@/types";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

const TYPES: WorkingScheduleType[] = ["Fixed", "Flexible", "Shift-Based", "Remote"];
const DAY_POOL = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function WorkingSchedulesView() {
  const { can } = useAuth();
  const canEdit = can("schedule:edit");

  const [schedules, setSchedules] = useState<WorkingSchedule[]>(INITIAL_WORKING_SCHEDULES);
  const [query, setQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<WorkingSchedule | null>(null);
  const [form, setForm] = useState({
    name: "",
    type: "Fixed" as WorkingScheduleType,
    daysPerWeek: 5,
    hoursPerDay: 8,
    startTime: "09:30",
    endTime: "18:30",
    breakMinutes: 60,
  });

  const filtered = schedules.filter((s) => {
    const q = query.trim().toLowerCase();
    return !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: "",
      type: "Fixed",
      daysPerWeek: 5,
      hoursPerDay: 8,
      startTime: "09:30",
      endTime: "18:30",
      breakMinutes: 60,
    });
    setDialogOpen(true);
  };

  const openEdit = (s: WorkingSchedule) => {
    setEditing(s);
    setForm({
      name: s.name,
      type: s.type,
      daysPerWeek: s.daysPerWeek,
      hoursPerDay: s.hoursPerDay,
      startTime: s.startTime,
      endTime: s.endTime,
      breakMinutes: s.breakMinutes,
    });
    setDialogOpen(true);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const weeklyHours = form.daysPerWeek * form.hoursPerDay;
    const workDays = DAY_POOL.slice(0, form.daysPerWeek);

    if (editing) {
      setSchedules((prev) =>
        prev.map((s) => (s.id === editing.id ? { ...s, ...form, weeklyHours, workDays } : s))
      );
      toast.success(form.name + " updated");
    } else {
      setSchedules((prev) => [
        {
          id: "WS-" + String(prev.length + 1).padStart(3, "0"),
          code: form.name.slice(0, 8).toUpperCase().replace(/\s+/g, "-"),
          ...form,
          weeklyHours,
          workDays,
          assignedEmployees: 0,
          status: "Draft",
        },
        ...prev,
      ]);
      toast.success(form.name + " created");
    }
    setDialogOpen(false);
  };

  const columns: Column<WorkingSchedule>[] = [
    {
      key: "name",
      header: "Schedule",
      render: (s) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-pp-text">{s.name}</div>
          <div className="truncate t-meta num text-pp-text-muted">{s.code}</div>
        </div>
      ),
    },
    { key: "type", header: "Type", render: (s) => s.type },
    {
      key: "days",
      header: "Working Days",
      hideBelow: "lg",
      render: (s) => s.workDays.join(", "),
    },
    {
      key: "hours",
      header: "Hours",
      hideBelow: "md",
      render: (s) => (
        <span className="num">
          {s.startTime} - {s.endTime}
        </span>
      ),
    },
    { key: "weekly", header: "Weekly Hours", numeric: true, render: (s) => s.weeklyHours + "h" },
    { key: "assigned", header: "Employees", numeric: true, render: (s) => s.assignedEmployees },
    { key: "status", header: "Status", width: "100px", render: (s) => <StatusBadge status={s.status} /> },
    {
      key: "actions",
      header: "",
      width: "80px",
      render: (s) =>
        canEdit ? (
          <Button size="sm" variant="outline" className="h-7" onClick={() => openEdit(s)}>
            Edit
          </Button>
        ) : null,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Working Schedules"
        description="Define work patterns used by attendance validation and payroll calculation."
        actions={
          canEdit && (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> New Schedule
            </Button>
          )
        }
      />

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search schedule name or code"
            className="pl-8"
          />
        </div>
        <span className="ml-auto t-meta text-pp-text-muted">{filtered.length} records</span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(s) => s.id}
        emptyMessage="No schedules found"
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Schedule" : "New Schedule"}</DialogTitle>
            <DialogDescription>
              Weekly hours are derived from days per week and hours per day.
            </DialogDescription>
          </DialogHeader>

          <form id="schedule-form" onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="t-label">Schedule Name</Label>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Weekend Support Shift"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="t-label">Type</Label>
                <Select
                  value={form.type}
                  onValueChange={(v) => v && setForm({ ...form, type: v as WorkingScheduleType })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="t-label">Break (minutes)</Label>
                <Input
                  type="number"
                  min={0}
                  max={180}
                  value={form.breakMinutes}
                  onChange={(e) => setForm({ ...form, breakMinutes: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="t-label">Days per Week</Label>
                <Input
                  type="number"
                  min={1}
                  max={7}
                  value={form.daysPerWeek}
                  onChange={(e) => setForm({ ...form, daysPerWeek: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="t-label">Hours per Day</Label>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={form.hoursPerDay}
                  onChange={(e) => setForm({ ...form, hoursPerDay: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="t-label">Start Time</Label>
                <Input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="t-label">End Time</Label>
                <Input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                />
              </div>
            </div>

            <div className="rounded-md border border-pp-border-light bg-[#F8FAFC] p-2.5 t-secondary text-pp-text-secondary">
              Weekly hours:{" "}
              <span className="num font-medium text-pp-text">
                {form.daysPerWeek * form.hoursPerDay}h
              </span>
            </div>
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="schedule-form">
              {editing ? "Save Changes" : "Create Schedule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
