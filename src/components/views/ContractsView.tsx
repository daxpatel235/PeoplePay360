"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type {
  ContractRead,
  EmployeeRead,
  Page,
  SalaryStructureRead,
  WorkingScheduleRead,
} from "@/types/api";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge, KpiCard } from "@/components/erp";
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
import { formatINR } from "@/lib/utils";

const PAGE_SIZE = 25;

const WAGE_TYPES = ["MONTHLY", "ANNUAL", "HOURLY", "DAILY"] as const;
const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"] as const;
const CONTRACT_STATUSES = ["DRAFT", "ACTIVE", "EXPIRED", "TERMINATED", "CANCELLED"] as const;

/** Backend enum -> the label StatusBadge already styles. */
const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  EXPIRED: "Expired",
  TERMINATED: "Terminated",
  CANCELLED: "Cancelled",
};

const TYPE_LABEL: Record<string, string> = {
  FULL_TIME: "Full-Time",
  PART_TIME: "Part-Time",
  CONTRACT: "Contract",
  INTERN: "Intern",
};

const EMPTY_DRAFT = {
  employee_id: "",
  start_date: "",
  end_date: "",
  wage: "",
  wage_type: "MONTHLY",
  employment_type: "FULL_TIME",
  salary_structure_id: "",
  working_schedule_id: "",
  status: "DRAFT",
  job_position: "",
  department: "",
};

/** Days until the contract ends; null for an open-ended contract. */
function daysRemaining(endDate: string | null): number | null {
  if (!endDate) return null;
  return Math.round((new Date(endDate).getTime() - Date.now()) / 86_400_000);
}

export function ContractsView() {
  const { can } = useAuth();
  const canEdit = can("contract:edit");
  const canViewEmployees = can("employee:view");
  const canViewSalary = can("salary:view");
  const canViewSchedules = can("schedule:view");

  const [contracts, setContracts] = useState<ContractRead[]>([]);
  const [employees, setEmployees] = useState<EmployeeRead[]>([]);
  const [structures, setStructures] = useState<SalaryStructureRead[]>([]);
  const [schedules, setSchedules] = useState<WorkingScheduleRead[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const loadContracts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Page<ContractRead>>("/contracts", {
        page,
        page_size: PAGE_SIZE,
        status: statusFilter === "all" ? undefined : statusFilter,
      });
      setContracts(data.items);
      setTotal(data.total);
      setTotalPages(data.total_pages);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load contracts.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    (async () => {
      await loadContracts();
    })();
  }, [loadContracts]);

  // Reference data for the row join and the create form's dropdowns. Each
  // request is gated on its own permission: this screen is reachable with
  // contract:view alone, and a user may hold that without employee:view,
  // salary:view or schedule:view. allSettled keeps one refusal from
  // emptying the others.
  useEffect(() => {
    (async () => {
      const [emp, str, sch] = await Promise.allSettled([
        canViewEmployees
          ? api.get<Page<EmployeeRead>>("/employees", { page: 1, page_size: 200 })
          : Promise.reject(new Error("not permitted")),
        canViewSalary
          ? api.get<Page<SalaryStructureRead>>("/salary-structures", {
              page: 1,
              page_size: 100,
            })
          : Promise.reject(new Error("not permitted")),
        canViewSchedules
          ? api.get<WorkingScheduleRead[]>("/working-schedules")
          : Promise.reject(new Error("not permitted")),
      ]);
      if (emp.status === "fulfilled") setEmployees(emp.value.items);
      if (str.status === "fulfilled") setStructures(str.value.items);
      if (sch.status === "fulfilled") setSchedules(sch.value);
    })();
  }, [canViewEmployees, canViewSalary, canViewSchedules]);

  const openSheet = () => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setIsOpen(true);
  };

  const submit = async () => {
    const nextErrors: Record<string, string> = {};
    if (!draft.employee_id) nextErrors.employee_id = "Select an employee";
    if (!draft.start_date) nextErrors.start_date = "Start date is required";
    if (draft.end_date && draft.end_date < draft.start_date)
      nextErrors.end_date = "End date must be on or after the start date";
    const wage = Number(draft.wage);
    if (!draft.wage || Number.isNaN(wage) || wage < 0)
      nextErrors.wage = "Enter a valid wage";

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await api.post<ContractRead>("/contracts", {
        employee_id: draft.employee_id,
        start_date: draft.start_date,
        end_date: draft.end_date || null,
        wage: draft.wage,
        wage_type: draft.wage_type,
        employment_type: draft.employment_type,
        status: draft.status,
        salary_structure_id: draft.salary_structure_id || undefined,
        working_schedule_id: draft.working_schedule_id || undefined,
        job_position: draft.job_position || undefined,
        department: draft.department || undefined,
      });
      setIsOpen(false);
      toast.success("Contract created.");
      await loadContracts();
    } catch (err) {
      // The backend refuses a second ACTIVE contract overlapping an existing
      // one; surface that message rather than a generic failure.
      toast.error(err instanceof ApiError ? err.message : "Failed to create contract.");
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contracts;
    return contracts.filter((c) => {
      const employee = employeeById.get(c.employee_id);
      return (
        c.contract_number.toLowerCase().includes(q) ||
        (employee?.full_name.toLowerCase().includes(q) ?? false) ||
        (c.job_position?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [contracts, query, employeeById]);

  const activeCount = contracts.filter((c) => c.status === "ACTIVE").length;
  const expiringSoon = contracts.filter((c) => {
    const days = daysRemaining(c.end_date);
    return c.status === "ACTIVE" && days !== null && days >= 0 && days <= 30;
  });
  // Annualised so mixed wage types roll up into one comparable figure.
  const contractedValue = contracts
    .filter((c) => c.status === "ACTIVE")
    .reduce((sum, c) => {
      const wage = Number(c.wage) || 0;
      return sum + (c.wage_type === "MONTHLY" ? wage * 12 : wage);
    }, 0);

  const columns: Column<ContractRead>[] = [
    {
      key: "code",
      header: "Contract",
      render: (c) => <span className="num font-medium text-pp-text">{c.contract_number}</span>,
    },
    {
      key: "employee",
      header: "Employee",
      render: (c) => {
        const employee = employeeById.get(c.employee_id);
        return (
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">
              {employee?.full_name ?? `Employee ${c.employee_id.slice(0, 8)}`}
            </div>
            <div className="truncate t-meta text-pp-text-muted">
              {c.job_position ?? employee?.job_position ?? "-"} ·{" "}
              {c.department ?? employee?.department ?? "-"}
            </div>
          </div>
        );
      },
    },
    {
      key: "type",
      header: "Type",
      hideBelow: "lg",
      render: (c) => TYPE_LABEL[c.employment_type] ?? c.employment_type,
    },
    {
      key: "period",
      header: "Validity",
      hideBelow: "md",
      render: (c) => (
        <span className="num text-pp-text-secondary">
          {c.start_date} to {c.end_date ?? "open-ended"}
        </span>
      ),
    },
    {
      key: "wage",
      header: "Wage",
      numeric: true,
      render: (c) => (
        <span>
          {formatINR(Number(c.wage) || 0)}
          <span className="t-meta text-pp-text-muted">
            {c.wage_type === "MONTHLY" ? " /mo" : c.wage_type === "ANNUAL" ? " /yr" : ""}
          </span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "120px",
      render: (c) => <StatusBadge status={STATUS_LABEL[c.status] ?? c.status} />,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Contracts"
        description="Employment agreements, terms, and renewal tracking."
        actions={
          canEdit && (
            <Button onClick={openSheet}>
              <Plus className="h-4 w-4" /> New Contract
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total Contracts" value={total} />
        <KpiCard label="Active (page)" value={activeCount} tone="success" />
        <KpiCard
          label="Expiring in 30d"
          value={expiringSoon.length}
          tone="warning"
          icon={AlertTriangle}
        />
        <KpiCard label="Annualised Value" value={formatINR(contractedValue)} />
      </div>

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter this page by contract, employee, or position"
            className="pl-8"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            // Reset to the first page alongside the filter.
            setStatusFilter(v ?? "all");
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {CONTRACT_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {STATUS_LABEL[s]}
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
        rows={filtered}
        getRowId={(c) => c.id}
        emptyMessage={loading ? "Loading contracts..." : "No contracts found"}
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

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>New Contract</SheetTitle>
            <SheetDescription>
              Payroll uses the contract that applies to the pay period, so an employee
              may hold only one active contract at a time.
            </SheetDescription>
          </SheetHeader>

          <form
            id="contract-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-3 px-4"
          >
            <Field label="Employee" error={errors.employee_id}>
              <Select
                value={draft.employee_id}
                onValueChange={(v) => v && setDraft((d) => ({ ...d, employee_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select an employee" />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.full_name} ({e.employee_code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start Date" error={errors.start_date}>
                <Input
                  value={draft.start_date}
                  onChange={(e) => setDraft((d) => ({ ...d, start_date: e.target.value }))}
                  type="date"
                />
              </Field>
              <Field label="End Date (optional)" error={errors.end_date}>
                <Input
                  value={draft.end_date}
                  onChange={(e) => setDraft((d) => ({ ...d, end_date: e.target.value }))}
                  type="date"
                />
              </Field>
              <Field label="Wage" error={errors.wage}>
                <Input
                  value={draft.wage}
                  onChange={(e) => setDraft((d) => ({ ...d, wage: e.target.value }))}
                  type="number"
                  min={0}
                  placeholder="0"
                  className="num"
                />
              </Field>
              <Field label="Wage Type">
                <Select
                  value={draft.wage_type}
                  onValueChange={(v) => v && setDraft((d) => ({ ...d, wage_type: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WAGE_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t.charAt(0) + t.slice(1).toLowerCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Employment Type">
                <Select
                  value={draft.employment_type}
                  onValueChange={(v) => v && setDraft((d) => ({ ...d, employment_type: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EMPLOYMENT_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {TYPE_LABEL[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Status">
                <Select
                  value={draft.status}
                  onValueChange={(v) => v && setDraft((d) => ({ ...d, status: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONTRACT_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {STATUS_LABEL[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <Field label="Salary Structure">
              <Select
                value={draft.salary_structure_id}
                onValueChange={(v) => v && setDraft((d) => ({ ...d, salary_structure_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a structure" />
                </SelectTrigger>
                <SelectContent>
                  {structures.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.rule_count} rules)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Working Schedule">
              <Select
                value={draft.working_schedule_id}
                onValueChange={(v) => v && setDraft((d) => ({ ...d, working_schedule_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a schedule" />
                </SelectTrigger>
                <SelectContent>
                  {schedules.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.weekly_hours}h/week)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="contract-form" disabled={submitting}>
              {submitting ? "Creating..." : "Create Contract"}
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
