"use client";

import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Plus, Download, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { INITIAL_EMPLOYEES, INITIAL_WORKING_SCHEDULES } from "@/data/mock-data";
import { Employee, Department } from "@/types";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuth } from "@/context/AuthContext";
import { useEmployeeAddDrawer } from "@/context/EmployeeAddDrawerContext";
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";

const DEPARTMENTS = ["Engineering", "Product", "Sales", "Finance", "HR", "Operations"] as const;

const schema = z.object({
  name: z.string().min(2, "Full name is required"),
  email: z.string().email("Enter a valid work email"),
  role: z.string().min(2, "Job position is required"),
  department: z.enum(DEPARTMENTS),
  phone: z.string().min(6, "Phone is required"),
  joiningDate: z.string().min(1, "Joining date is required"),
  workingScheduleId: z.string().min(1, "Working schedule is required"),
  ctcAnnual: z.coerce.number().min(100000, "CTC must be at least 1,00,000"),
});

type FormValues = z.input<typeof schema>;

const PAGE_SIZE = 10;

export function EmployeesView() {
  const { can } = useAuth();
  const { isOpen, open, close } = useEmployeeAddDrawer();
  const canEdit = can("employee:edit");

  const [employees, setEmployees] = useState<Employee[]>(INITIAL_EMPLOYEES);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      email: "",
      role: "",
      department: "Engineering",
      phone: "",
      joiningDate: "",
      workingScheduleId: "WS-001",
      ctcAnnual: 1200000,
    },
  });

  const filtered = employees.filter((e) => {
    const q = query.trim().toLowerCase();
    const matchQ =
      !q ||
      e.name.toLowerCase().includes(q) ||
      e.id.toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q) ||
      e.role.toLowerCase().includes(q);
    return (
      matchQ &&
      (dept === "all" || e.department === dept) &&
      (status === "all" || e.status === status)
    );
  });

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const onSubmit = (values: FormValues) => {
    const parsed = schema.parse(values);
    const nextNum = 129 + employees.length - INITIAL_EMPLOYEES.length;
    const emp: Employee = {
      id: "EMP-00" + nextNum,
      name: parsed.name,
      role: parsed.role,
      department: parsed.department as Department,
      email: parsed.email,
      phone: parsed.phone,
      status: "Active",
      joiningDate: new Date(parsed.joiningDate).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      contract: "Active - Standard",
      pan: "AAACP0000Z",
      avatar: INITIAL_EMPLOYEES[0].avatar,
      attendanceRate: 100,
      attendanceDays: { present: 0, paidLeave: 0, unexcused: 0 },
      baseWage: Math.round(parsed.ctcAnnual / 36),
      ctcAnnual: parsed.ctcAnnual,
      bankAccount: "-",
      ifsc: "-",
      workingScheduleId: parsed.workingScheduleId,
    };
    setEmployees((prev) => [emp, ...prev]);
    form.reset();
    close();
    toast.success(emp.name + " added");
  };

  const exportCsv = () => {
    const head = ["ID", "Name", "Department", "Position", "Email", "Status", "CTC"];
    const body = filtered.map((e) =>
      [
        e.id,
        JSON.stringify(e.name),
        e.department,
        JSON.stringify(e.role),
        e.email,
        e.status,
        e.ctcAnnual,
      ].join(",")
    );
    const url = encodeURI(
      "data:text/csv;charset=utf-8," + [head.join(","), ...body].join("\n")
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "employees_" + Date.now() + ".csv";
    a.click();
    toast.success("Export started");
  };

  const columns: Column<Employee>[] = [
    {
      key: "name",
      header: "Employee",
      render: (e) => (
        <div className="flex items-center gap-2">
          <img src={e.avatar} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" />
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">{e.name}</div>
            <div className="truncate t-meta text-pp-text-muted">{e.email}</div>
          </div>
        </div>
      ),
    },
    {
      key: "id",
      header: "ID",
      width: "110px",
      render: (e) => <span className="num text-pp-text-secondary">{e.id}</span>,
    },
    { key: "dept", header: "Department", render: (e) => e.department },
    { key: "role", header: "Job Position", hideBelow: "lg", render: (e) => e.role },
    {
      key: "schedule",
      header: "Schedule",
      hideBelow: "xl",
      render: (e) =>
        INITIAL_WORKING_SCHEDULES.find((s) => s.id === e.workingScheduleId)?.name ?? "-",
    },
    {
      key: "joined",
      header: "Joining Date",
      hideBelow: "md",
      render: (e) => <span className="num">{e.joiningDate}</span>,
    },
    { key: "ctc", header: "Annual CTC", numeric: true, render: (e) => formatINR(e.ctcAnnual) },
    {
      key: "status",
      header: "Status",
      width: "100px",
      render: (e) => <StatusBadge status={e.status} />,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Employees"
        description="Manage workforce records, positions, and schedule assignments."
        actions={
          <>
            <Button variant="outline" onClick={exportCsv}>
              <Download className="h-4 w-4" /> Export
            </Button>
            {canEdit && (
              <Button onClick={open}>
                <Plus className="h-4 w-4" /> New Employee
              </Button>
            )}
          </>
        }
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
            setDept(v ?? 'all');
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
            setStatus(v ?? 'all');
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="Active">Active</SelectItem>
            <SelectItem value="On Leave">On Leave</SelectItem>
            <SelectItem value="Inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>

        <span className="ml-auto t-meta text-pp-text-muted">
          {filtered.length} record{filtered.length === 1 ? "" : "s"}
        </span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(e) => e.id}
        selectedId={selectedId}
        onRowClick={(e) => setSelectedId(e.id)}
        emptyMessage="No employees match the current filters"
      />

      <div className="flex items-center justify-between">
        <span className="t-meta text-pp-text-muted">
          Showing {rows.length === 0 ? 0 : (current - 1) * PAGE_SIZE + 1}-
          {Math.min(current * PAGE_SIZE, filtered.length)} of {filtered.length}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={current === 1}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="px-2 t-secondary num text-pp-text-secondary">
            {current} / {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={current >= pageCount}
            onClick={() => setPage(current + 1)}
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
                <Field label="Full Name" error={form.formState.errors.name?.message}>
                  <Input {...form.register("name")} placeholder="e.g. Aditi Sharma" />
                </Field>
                <Field label="Work Email" error={form.formState.errors.email?.message}>
                  <Input {...form.register("email")} type="email" placeholder="name@company.com" />
                </Field>
                <Field label="Phone" error={form.formState.errors.phone?.message}>
                  <Input {...form.register("phone")} placeholder="+91 98200 00000" />
                </Field>
                <Field label="Job Position" error={form.formState.errors.role?.message}>
                  <Input {...form.register("role")} placeholder="e.g. Systems Engineer" />
                </Field>
                <Field label="Department">
                  <Select
                    value={form.watch("department")}
                    onValueChange={(v) => v && form.setValue("department", v as Department)}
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
                <Field label="Joining Date" error={form.formState.errors.joiningDate?.message}>
                  <Input {...form.register("joiningDate")} type="date" />
                </Field>
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="mb-2 t-subsection text-pp-text">Work Information</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Working Schedule">
                  <Select
                    value={form.watch("workingScheduleId")}
                    onValueChange={(v) => v && form.setValue("workingScheduleId", v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INITIAL_WORKING_SCHEDULES.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Annual CTC" error={form.formState.errors.ctcAnnual?.message}>
                  <Input {...form.register("ctcAnnual")} type="number" step={50000} />
                </Field>
              </div>
            </fieldset>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" form="employee-form">
              Create Employee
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
