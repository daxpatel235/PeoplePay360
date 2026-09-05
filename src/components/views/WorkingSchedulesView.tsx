"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { WorkingScheduleRead } from "@/types/api";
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

/** Backend ScheduleType enum -> the label shown in the form. */
const TYPE_LABEL: Record<string, string> = {
  FIXED: "Fixed",
  FLEXIBLE: "Flexible",
  SHIFT_BASED: "Shift-Based",
  REMOTE: "Remote",
};
const SCHEDULE_TYPES = Object.keys(TYPE_LABEL);

/** weekday index matches the backend: 0 = Monday ... 6 = Sunday. */
const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const DEFAULT_START = "09:30";
const DEFAULT_END = "18:30";

type DayDraft = {
  is_working_day: boolean;
  start_time: string;
  end_time: string;
  break_minutes: number;
};

/** Mon-Fri working, weekend off - the shape most schedules start from. */
function defaultDays(): DayDraft[] {
  return DAY_LABELS.map((_, weekday) => ({
    is_working_day: weekday < 5,
    start_time: DEFAULT_START,
    end_time: DEFAULT_END,
    break_minutes: 60,
  }));
}

/** The API sends times as HH:MM:SS; <input type="time"> wants HH:MM. */
function toInputTime(value: string | null, fallback: string): string {
  return value ? value.slice(0, 5) : fallback;
}

function daysFromSchedule(schedule: WorkingScheduleRead): DayDraft[] {
  const byWeekday = new Map(schedule.days.map((d) => [d.weekday, d]));
  return DAY_LABELS.map((_, weekday) => {
    const day = byWeekday.get(weekday);
    if (!day) {
      return { is_working_day: false, start_time: DEFAULT_START, end_time: DEFAULT_END, break_minutes: 0 };
    }
    return {
      is_working_day: day.is_working_day,
      start_time: toInputTime(day.start_time, DEFAULT_START),
      end_time: toInputTime(day.end_time, DEFAULT_END),
      break_minutes: day.break_minutes,
    };
  });
}

/**
 * Mirrors the backend's derivation (WorkingScheduleService) so the figure
 * previewed in the form matches the `weekly_hours` the server sends back.
 * Non-working days contribute nothing.
 */
function weeklyHoursOf(days: DayDraft[]): number {
  return days.reduce((total, day) => {
    if (!day.is_working_day || !day.start_time || !day.end_time) return total;
    const [sh, sm] = day.start_time.split(":").map(Number);
    const [eh, em] = day.end_time.split(":").map(Number);
    const minutes = eh * 60 + em - (sh * 60 + sm) - day.break_minutes;
    return total + Math.max(0, minutes) / 60;
  }, 0);
}

function workingDayLabels(schedule: WorkingScheduleRead): string {
  const labels = schedule.days
    .filter((d) => d.is_working_day)
    .sort((a, b) => a.weekday - b.weekday)
    .map((d) => DAY_LABELS[d.weekday]);
  return labels.length > 0 ? labels.join(", ") : "-";
}

/** The common start/end across working days, for the compact list column. */
function hoursLabel(schedule: WorkingScheduleRead): string {
  const working = schedule.days.filter((d) => d.is_working_day && d.start_time && d.end_time);
  if (working.length === 0) return "-";
  const first = working[0];
  const uniform = working.every(
    (d) => d.start_time === first.start_time && d.end_time === first.end_time
  );
  const window = `${toInputTime(first.start_time, "")} - ${toInputTime(first.end_time, "")}`;
  return uniform ? window : `${window} (varies)`;
}

export function WorkingSchedulesView() {
  const { can } = useAuth();
  const canEdit = can("schedule:edit");

  const [schedules, setSchedules] = useState<WorkingScheduleRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<WorkingScheduleRead | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    name: "",
    code: "",
    schedule_type: "FIXED",
    days: defaultDays(),
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // active_only=false: an inactive schedule must stay visible so it can be
      // reactivated, and its assigned employees remain explainable.
      const data = await api.get<WorkingScheduleRead[]>("/working-schedules", {
        active_only: false,
      });
      setSchedules(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load schedules.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return schedules;
    return schedules.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
    );
  }, [schedules, query]);

  const openCreate = () => {
    setEditing(null);
    setErrors({});
    setForm({ name: "", code: "", schedule_type: "FIXED", days: defaultDays() });
    setDialogOpen(true);
  };

  const openEdit = (schedule: WorkingScheduleRead) => {
    setEditing(schedule);
    setErrors({});
    setForm({
      name: schedule.name,
      code: schedule.code,
      schedule_type: schedule.schedule_type,
      days: daysFromSchedule(schedule),
    });
    setDialogOpen(true);
  };

  const setDay = (weekday: number, patch: Partial<DayDraft>) =>
    setForm((f) => ({
      ...f,
      days: f.days.map((d, i) => (i === weekday ? { ...d, ...patch } : d)),
    }));

  const submit = async () => {
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim()) nextErrors.name = "Schedule name is required";
    if (!editing && !form.code.trim()) nextErrors.code = "Code is required";
    if (!form.days.some((d) => d.is_working_day))
      nextErrors.days = "Select at least one working day";
    else if (
      form.days.some(
        (d) => d.is_working_day && d.end_time <= d.start_time
      )
    )
      nextErrors.days = "Each working day must end after it starts";

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    // weekly_hours is derived server-side and deliberately not sent.
    const days = form.days.map((d, weekday) => ({
      weekday,
      is_working_day: d.is_working_day,
      start_time: d.is_working_day ? `${d.start_time}:00` : null,
      end_time: d.is_working_day ? `${d.end_time}:00` : null,
      break_minutes: d.is_working_day ? d.break_minutes : 0,
    }));

    setSubmitting(true);
    try {
      if (editing) {
        await api.patch<WorkingScheduleRead>(`/working-schedules/${editing.id}`, {
          name: form.name.trim(),
          schedule_type: form.schedule_type,
          days,
        });
        toast.success(`${form.name.trim()} updated.`);
      } else {
        await api.post<WorkingScheduleRead>("/working-schedules", {
          name: form.name.trim(),
          code: form.code.trim().toUpperCase(),
          schedule_type: form.schedule_type,
          days,
        });
        toast.success(`${form.name.trim()} created.`);
      }
      setDialogOpen(false);
      await load();
    } catch (err) {
      // A duplicate code comes back as 409 with a usable message.
      toast.error(err instanceof ApiError ? err.message : "Failed to save the schedule.");
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<WorkingScheduleRead>[] = [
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
    {
      key: "type",
      header: "Type",
      render: (s) => TYPE_LABEL[s.schedule_type] ?? s.schedule_type,
    },
    {
      key: "days",
      header: "Working Days",
      hideBelow: "lg",
      render: (s) => workingDayLabels(s),
    },
    {
      key: "hours",
      header: "Hours",
      hideBelow: "md",
      render: (s) => <span className="num">{hoursLabel(s)}</span>,
    },
    {
      key: "weekly",
      header: "Weekly Hours",
      numeric: true,
      render: (s) => `${Number(s.weekly_hours)}h`,
    },
    {
      key: "status",
      header: "Status",
      width: "100px",
      render: (s) => <StatusBadge status={s.active ? "Active" : "Inactive"} />,
    },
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

  const previewHours = weeklyHoursOf(form.days);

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
        <span className="ml-auto t-meta text-pp-text-muted">
          {loading ? "Loading..." : `${filtered.length} record${filtered.length === 1 ? "" : "s"}`}
        </span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(s) => s.id}
        emptyMessage={loading ? "Loading schedules..." : "No schedules found"}
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Schedule" : "New Schedule"}</DialogTitle>
            <DialogDescription>
              Weekly hours are calculated by the server from the day pattern below.
            </DialogDescription>
          </DialogHeader>

          <form
            id="schedule-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Schedule Name" error={errors.name}>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Weekend Support Shift"
                />
              </Field>
              <Field label="Code" error={errors.code}>
                <Input
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="e.g. WKND"
                  className="num"
                  // The code identifies the schedule to contracts and payroll;
                  // changing it later would orphan those references.
                  disabled={editing !== null}
                />
              </Field>
            </div>

            <Field label="Type">
              <Select
                value={form.schedule_type}
                onValueChange={(v) => v && setForm({ ...form, schedule_type: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCHEDULE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <fieldset className="space-y-2 border-t border-pp-border-light pt-3">
              <legend className="t-label text-pp-text">Weekly Pattern</legend>
              {errors.days && <p className="t-meta text-pp-error">{errors.days}</p>}
              <div className="space-y-1.5">
                {form.days.map((day, weekday) => (
                  <div
                    key={weekday}
                    className="grid grid-cols-[64px_1fr_1fr_84px] items-center gap-2"
                  >
                    <label className="flex items-center gap-1.5 t-secondary text-pp-text">
                      <input
                        type="checkbox"
                        checked={day.is_working_day}
                        onChange={(e) =>
                          setDay(weekday, { is_working_day: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-pp-primary"
                      />
                      {DAY_LABELS[weekday]}
                    </label>
                    <Input
                      type="time"
                      value={day.start_time}
                      disabled={!day.is_working_day}
                      onChange={(e) => setDay(weekday, { start_time: e.target.value })}
                      className="num h-8"
                    />
                    <Input
                      type="time"
                      value={day.end_time}
                      disabled={!day.is_working_day}
                      onChange={(e) => setDay(weekday, { end_time: e.target.value })}
                      className="num h-8"
                    />
                    <Input
                      type="number"
                      min={0}
                      max={480}
                      value={day.break_minutes}
                      disabled={!day.is_working_day}
                      onChange={(e) =>
                        setDay(weekday, { break_minutes: Number(e.target.value) })
                      }
                      className="num h-8"
                      title="Break minutes"
                    />
                  </div>
                ))}
              </div>
              <p className="t-meta text-pp-text-muted">
                Columns: working day, start, end, break (minutes).
              </p>
            </fieldset>

            <div className="rounded-md border border-pp-border-light bg-[#F8FAFC] p-2.5 t-secondary text-pp-text-secondary">
              Weekly hours:{" "}
              <span className="num font-medium text-pp-text">
                {previewHours.toFixed(2).replace(/\.00$/, "")}h
              </span>
            </div>
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="schedule-form" disabled={submitting}>
              {submitting ? "Saving..." : editing ? "Save Changes" : "Create Schedule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
