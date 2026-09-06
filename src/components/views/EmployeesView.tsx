"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  Archive,
  ArchiveRestore,
  UserMinus,
  UserCheck,
  PauseCircle,
  Eye,
} from "lucide-react";
import {
  PageShell,
  PageHeader,
  Toolbar,
  DataTable,
  StatusBadge,
  RowActions,
  ArchiveTabs,
  ArchivedNotice,
} from "@/components/erp";
import type { Column, RowAction } from "@/components/erp";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuth } from "@/context/AuthContext";
import { useEmployeeAddDrawer } from "@/context/EmployeeAddDrawerContext";
import { api, ApiError } from "@/lib/api";
import { toast } from "sonner";

interface EmployeeRead {
  id: string;
  employee_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  phone: string | null;
  hire_date: string;
  department: string;
  job_position: string;
  employee_type: string;
  status: string;
  working_schedule_id: string | null;
  avatar_url: string | null;
  is_archived: boolean;
  archive_reason: string | null;
}

interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

interface WorkingScheduleOption {
  id: string;
  name: string;
  code: string;
}

const DEPARTMENTS = ["Engineering", "Product", "Sales", "Finance", "HR", "Operations"] as const;
const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On Leave",
  INACTIVE: "Inactive",
  TERMINATED: "Terminated",
};

const schema = z.object({
  first_name: z.string().min(1, "First name is required"),
  last_name: z.string().min(1, "Last name is required"),
  email: z.string().email("Enter a valid work email"),
  phone: z.string().optional(),
  job_position: z.string().min(2, "Job position is required"),
  department: z.enum(DEPARTMENTS),
  hire_date: z.string().min(1, "Hire date is required"),
  working_schedule_id: z.string().optional(),
});

type FormValues = z.input<typeof schema>;

const PAGE_SIZE = 25;

export function EmployeesView() {
  const router = useRouter();
  const { can } = useAuth();
  const { isOpen, open, close } = useEmployeeAddDrawer();
  const canEdit = can("employee:edit");

  const [items, setItems] = useState<EmployeeRead[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [schedules, setSchedules] = useState<WorkingScheduleOption[]>([]);

  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  // Active vs Archived. Nothing is ever deleted, so the archived set is a
  // first-class view of the same data rather than a hidden graveyard.
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [busyId, setBusyId] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      first_name: "",
      last_name: "",
      email: "",
      phone: "",
      job_position: "",
      department: "Engineering",
      hire_date: "",
      working_schedule_id: undefined,
    },
  });

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Page<EmployeeRead>>("/employees", {
        page,
        page_size: PAGE_SIZE,
        search: query || undefined,
        department: dept === "all" ? undefined : dept,
        status: status === "all" ? undefined : status,
        archived: tab === "archived" ? true : undefined,
      });
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.total_pages);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load employees.");
    } finally {
      setLoading(false);
    }
  }, [page, query, dept, status, tab]);

  useEffect(() => {
    (async () => {
      await loadEmployees();
    })();
  }, [loadEmployees]);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.get<WorkingScheduleOption[]>("/working-schedules");
        setSchedules(data);
      } catch {
        // Non-fatal: the schedule field just shows no options.
      }
    })();
  }, []);

  const onSubmit = async (values: FormValues) => {
    const parsed = schema.parse(values);
    setSubmitting(true);
    try {
      const created = await api.post<EmployeeRead>("/employees", {
        first_name: parsed.first_name,
        last_name: parsed.last_name,
        email: parsed.email,
        phone: parsed.phone || undefined,
        job_position: parsed.job_position,
        department: parsed.department,
        hire_date: parsed.hire_date,
        working_schedule_id: parsed.working_schedule_id || undefined,
      });
      form.reset();
      close();
      toast.success(`${created.full_name} added.`);
      await loadEmployees();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to create employee.");
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Every lifecycle transition goes through here: one POST, one toast, one
   * reload. There is deliberately no delete handler - the API has no
   * employee DELETE, and the actions below cover every reason someone would
   * have wanted one.
   */
  const runAction = async (
    employee: EmployeeRead,
    action: string,
    body: Record<string, unknown> = {},
    successMessage?: string
  ) => {
    setBusyId(employee.id);
    try {
      const updated = await api.post<EmployeeRead>(
        `/employees/${employee.id}/${action}`,
        body
      );
      toast.success(successMessage ?? `${updated.full_name} updated.`);
      await loadEmployees();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  const actionsFor = (e: EmployeeRead): RowAction[] => {
    const terminated = e.status === "TERMINATED";
    const onLeave = e.status === "ON_LEAVE";
    return [
      {
        key: "open",
        label: "Open profile",
        icon: Eye,
        onSelect: () => router.push(`/employees/${e.id}`),
      },
      {
        key: "restore",
        label: "Restore to directory",
        icon: ArchiveRestore,
        hidden: !e.is_archived || !canEdit,
        onSelect: () =>
          runAction(e, "restore", {}, `${e.full_name} restored to the directory.`),
      },
      {
        key: "reactivate",
        label: "Reactivate",
        icon: UserCheck,
        hidden: e.is_archived || !canEdit || e.status === "ACTIVE",
        onSelect: () => runAction(e, "reactivate", {}, `${e.full_name} is active again.`),
      },
      {
        key: "on-leave",
        label: onLeave ? "Mark as active" : "Mark as on leave",
        icon: PauseCircle,
        hidden: e.is_archived || !canEdit || terminated,
        onSelect: () =>
          runAction(e, "status", { status: onLeave ? "ACTIVE" : "ON_LEAVE" }),
      },
      {
        key: "inactive",
        label: "Mark as inactive",
        icon: PauseCircle,
        hidden: e.is_archived || !canEdit || terminated || e.status === "INACTIVE",
        withdrawing: true,
        onSelect: () => runAction(e, "status", { status: "INACTIVE" }),
      },
      {
        key: "terminate",
        label: "Terminate employment",
        icon: UserMinus,
        hidden: e.is_archived || !canEdit,
        disabled: terminated,
        disabledReason: "This employee is already terminated.",
        withdrawing: true,
        onSelect: () =>
          runAction(e, "terminate", {}, `${e.full_name} terminated. Payroll history kept.`),
      },
      {
        key: "archive",
        label: "Archive",
        icon: Archive,
        hidden: e.is_archived || !canEdit,
        withdrawing: true,
        onSelect: () =>
          runAction(
            e,
            "archive",
            {},
            `${e.full_name} archived. Nothing deleted - restore any time.`
          ),
      },
    ];
  };

  const columns: Column<EmployeeRead>[] = [
    {
      key: "name",
      header: "Employee",
      render: (e) => (
        <div className="flex items-center gap-2">
          {e.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={e.avatar_url}
              alt=""
              className="h-7 w-7 shrink-0 rounded-full border border-pp-border-light bg-pp-primary-light object-cover"
            />
          ) : (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pp-primary-light text-[11px] font-semibold text-pp-primary">
              {e.first_name[0]}
              {e.last_name[0]}
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">{e.full_name}</div>
            <div className="truncate t-meta text-pp-text-muted">{e.email}</div>
          </div>
        </div>
      ),
    },
    {
      key: "id",
      header: "ID",
      width: "110px",
      render: (e) => <span className="num text-pp-text-secondary">{e.employee_code}</span>,
    },
    { key: "dept", header: "Department", render: (e) => e.department },
    { key: "role", header: "Job Position", hideBelow: "lg", render: (e) => e.job_position },
    {
      key: "hire_date",
      header: "Hire Date",
      hideBelow: "md",
      render: (e) => (
        <span className="num">
          {new Date(e.hire_date).toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "100px",
      render: (e) => <StatusBadge status={STATUS_LABEL[e.status] ?? e.status} />,
    },
    {
      key: "actions",
      header: "",
      width: "56px",
      render: (e) => (
        <div className="flex justify-end">
          <RowActions actions={actionsFor(e)} busy={busyId === e.id} />
        </div>
      ),
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Employees"
        description="Manage workforce records, positions, and schedule assignments."
        actions={
          canEdit &&
          tab === "active" && (
            <Button onClick={open}>
              <Plus className="h-4 w-4" /> New Employee
            </Button>
          )
        }
      />

      <ArchiveTabs
        value={tab}
        onChange={(next) => {
          setTab(next);
          setPage(1);
        }}
        activeLabel="Directory"
      />

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, ID, email, or position"
            className="pl-8"
          />
        </div>

        <Select
          value={dept}
          onValueChange={(v) => {
            setDept(v ?? "all");
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[170px]">
            <SelectValue placeholder="Department" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All departments</SelectItem>
            {DEPARTMENTS.map((d) => (
              <SelectItem key={d} value={d}>
                {d}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v ?? "all");
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="ON_LEAVE">On Leave</SelectItem>
            <SelectItem value="INACTIVE">Inactive</SelectItem>
            <SelectItem value="TERMINATED">Terminated</SelectItem>
          </SelectContent>
        </Select>

        <span className="ml-auto t-meta text-pp-text-muted">
          {total} record{total === 1 ? "" : "s"}
        </span>
      </Toolbar>

      {tab === "archived" && <ArchivedNotice entity="employees" />}

      <DataTable
        columns={columns}
        rows={items}
        getRowId={(e) => e.id}
        onRowClick={(e) => router.push(`/employees/${e.id}`)}
        emptyMessage={
          loading
            ? "Loading employees…"
            : tab === "archived"
              ? "No archived employees"
              : "No employees match the current filters"
        }
      />

      <div className="flex items-center justify-between">
        <span className="t-meta text-pp-text-muted">
          Showing {items.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}-
          {Math.min(page * PAGE_SIZE, total)} of {total}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="px-2 t-secondary num text-pp-text-secondary">
            {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Sheet open={isOpen} onOpenChange={(v) => (v ? open() : close())}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>New Employee</SheetTitle>
            <SheetDescription>
              Create an employee record and assign a working schedule.
            </SheetDescription>
          </SheetHeader>

          <form id="employee-form" onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 px-4">
            <fieldset className="space-y-3">
              <legend className="mb-2 t-subsection text-pp-text">Employee Information</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="First Name" error={form.formState.errors.first_name?.message}>
                  <Input {...form.register("first_name")} placeholder="e.g. Aditi" />
                </Field>
                <Field label="Last Name" error={form.formState.errors.last_name?.message}>
                  <Input {...form.register("last_name")} placeholder="e.g. Sharma" />
                </Field>
                <Field label="Work Email" error={form.formState.errors.email?.message}>
                  <Input {...form.register("email")} type="email" placeholder="name@company.com" />
                </Field>
                <Field label="Phone" error={form.formState.errors.phone?.message}>
                  <Input {...form.register("phone")} placeholder="+91 98200 00000" />
                </Field>
                <Field label="Job Position" error={form.formState.errors.job_position?.message}>
                  <Input {...form.register("job_position")} placeholder="e.g. Systems Engineer" />
                </Field>
                <Field label="Department">
                  <Select
                    value={form.watch("department")}
                    onValueChange={(v) => v && form.setValue("department", v as (typeof DEPARTMENTS)[number])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DEPARTMENTS.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Hire Date" error={form.formState.errors.hire_date?.message}>
                  <Input {...form.register("hire_date")} type="date" />
                </Field>
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="mb-2 t-subsection text-pp-text">Work Information</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Working Schedule">
                  <Select
                    value={form.watch("working_schedule_id") ?? "__none__"}
                    onValueChange={(v) =>
                      form.setValue(
                        "working_schedule_id",
                        !v || v === "__none__" ? undefined : v
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Unassigned</SelectItem>
                      {schedules.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </fieldset>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" form="employee-form" disabled={submitting}>
              {submitting ? "Creating…" : "Create Employee"}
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
