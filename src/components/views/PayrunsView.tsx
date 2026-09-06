"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Play,
  Check,
  ArrowRight,
  Banknote,
  AlertTriangle,
  Download,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { Page, PayrunRead, SalaryStructureRead } from "@/types/api";
import { PageShell, PageHeader, Section, KpiCard, StatusBadge, DataTable } from "@/components/erp";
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
import { formatINR, cn } from "@/lib/utils";

const STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  COMPUTED: "Computed",
  VALIDATED: "Validated",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

/** The payrun lifecycle, in order - drives the step tracker. */
const LIFECYCLE = [
  { status: "DRAFT", title: "Draft created", description: "Scope and period defined." },
  {
    status: "COMPUTED",
    title: "Payslips computed",
    description: "The engine resolved each employee's contract and applied the salary rules.",
  },
  {
    status: "VALIDATED",
    title: "Validated",
    description: "Checks passed and payslips are finalized as immutable history.",
  },
  {
    status: "PAID",
    title: "Marked paid",
    description: "A payment record was created for every payslip in the batch.",
  },
] as const;

function stepIndexFor(status: string): number {
  const index = LIFECYCLE.findIndex((s) => s.status === status);
  return index === -1 ? 0 : index;
}

function firstOfMonth(d: Date): string {
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

function endOfMonth(d: Date): string {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
}

export function PayrunsView() {
  const router = useRouter();
  const { can } = useAuth();
  const canRun = can("payrun:run");
  const canApprove = can("payrun:approve");
  const canViewSalary = can("salary:view");

  const [payruns, setPayruns] = useState<PayrunRead[]>([]);
  const [selected, setSelected] = useState<PayrunRead | null>(null);
  const [structures, setStructures] = useState<SalaryStructureRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(() => {
    // Default to the last completed month: the period payroll is normally run for.
    const lastMonth = new Date();
    lastMonth.setDate(1);
    lastMonth.setMonth(lastMonth.getMonth() - 1);
    return {
      name: `${lastMonth.toLocaleString("en-IN", { month: "long", year: "numeric" })} Payroll`,
      salary_structure_id: "",
      period_start: firstOfMonth(lastMonth),
      period_end: endOfMonth(lastMonth),
    };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const loadPayruns = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Page<PayrunRead>>("/payruns", { page: 1, page_size: 50 });
      setPayruns(data.items);
      // Keep the current selection in sync with refreshed data, else select
      // the newest run so the detail panel is never empty.
      setSelected((prev) => {
        if (!prev) return data.items[0] ?? null;
        return data.items.find((p) => p.id === prev.id) ?? data.items[0] ?? null;
      });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load payruns.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await loadPayruns();
    })();
  }, [loadPayruns]);

  /** Every payslip in the selected run, as one ZIP of PDFs. */
  const handleDownloadAllPayslips = async () => {
    if (!selected) return;
    setZipping(true);
    try {
      await api.download(
        `/payruns/${selected.id}/payslips.zip`,
        `payslips-${selected.reference}.zip`
      );
      toast.success("Payslips downloaded.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not download payslips.");
    } finally {
      setZipping(false);
    }
  };

  // Only needed to populate the create form, so it is skipped entirely for
  // a user who can view payruns but not salary configuration.
  useEffect(() => {
    if (!canViewSalary) return;
    (async () => {
      try {
        const data = await api.get<Page<SalaryStructureRead>>("/salary-structures", {
          page: 1,
          page_size: 100,
          active_only: true,
        });
        setStructures(data.items);
      } catch {
        // Non-fatal: the create form just shows no structure options.
      }
    })();
  }, [canViewSalary]);

  const createPayrun = async () => {
    const nextErrors: Record<string, string> = {};
    if (!draft.name.trim()) nextErrors.name = "Name is required";
    if (!draft.salary_structure_id) nextErrors.salary_structure_id = "Select a salary structure";
    if (!draft.period_start) nextErrors.period_start = "Period start is required";
    if (!draft.period_end) nextErrors.period_end = "Period end is required";
    if (draft.period_start && draft.period_end && draft.period_end < draft.period_start)
      nextErrors.period_end = "Period end must be on or after the start";

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setBusy(true);
    try {
      const created = await api.post<PayrunRead>("/payruns", {
        name: draft.name.trim(),
        salary_structure_id: draft.salary_structure_id,
        period_start: draft.period_start,
        period_end: draft.period_end,
      });
      setIsOpen(false);
      toast.success(`Payrun ${created.reference} created.`);
      await loadPayruns();
      setSelected(created);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to create payrun.");
    } finally {
      setBusy(false);
    }
  };

  /** Runs one lifecycle action against the selected payrun. */
  const runAction = async (
    action: "compute" | "validate" | "mark-paid",
    successMessage: string
  ) => {
    if (!selected) return;
    setBusy(true);
    try {
      const body =
        action === "mark-paid"
          ? { payment_method: "BANK_TRANSFER", payment_date: new Date().toISOString().slice(0, 10) }
          : undefined;
      await api.post<PayrunRead>(`/payruns/${selected.id}/${action}`, body);
      toast.success(successMessage);
      await loadPayruns();
    } catch (err) {
      // Blocking validation errors and missing bank details arrive here with
      // a message naming exactly what to fix.
      toast.error(err instanceof ApiError ? err.message : "The action could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const currentStep = selected ? stepIndexFor(selected.status) : 0;
  const warnings = selected?.warnings ?? [];

  const columns: Column<PayrunRead>[] = [
    {
      key: "reference",
      header: "Payrun",
      render: (p) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-pp-text">{p.name}</div>
          <div className="truncate t-meta num text-pp-text-muted">{p.reference}</div>
        </div>
      ),
    },
    {
      key: "period",
      header: "Period",
      hideBelow: "md",
      render: (p) => (
        <span className="num text-pp-text-secondary">
          {p.period_start} to {p.period_end}
        </span>
      ),
    },
    { key: "employees", header: "Employees", numeric: true, render: (p) => p.employee_count },
    {
      key: "net",
      header: "Net Payable",
      numeric: true,
      render: (p) => formatINR(Number(p.total_net) || 0),
    },
    {
      key: "status",
      header: "Status",
      width: "110px",
      render: (p) => <StatusBadge status={STATUS_LABEL[p.status] ?? p.status} />,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Payruns"
        description="Process monthly payroll batches through computation, validation and payment."
        actions={
          canRun && (
            <Button onClick={() => { setErrors({}); setIsOpen(true); }}>
              <Plus className="h-4 w-4" /> New Payrun
            </Button>
          )
        }
      />

      <DataTable
        columns={columns}
        rows={payruns}
        getRowId={(p) => p.id}
        onRowClick={(p) => setSelected(p)}
        selectedId={selected?.id ?? null}
        emptyMessage={loading ? "Loading payruns..." : "No payruns yet"}
      />

      {selected && (
        <>
          <div className="rounded-md border border-pp-border-light bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="t-section-title text-pp-text">{selected.reference}</span>
                  <StatusBadge status={STATUS_LABEL[selected.status] ?? selected.status} />
                </div>
                <div className="t-secondary text-pp-text-secondary">
                  {selected.period_start} to {selected.period_end} · {selected.employee_count}{" "}
                  employee{selected.employee_count === 1 ? "" : "s"}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {canRun && ["DRAFT", "COMPUTED"].includes(selected.status) && (
                  <Button disabled={busy} onClick={() => void runAction("compute", "Payslips computed.")}>
                    <Play className="h-4 w-4" /> Compute
                  </Button>
                )}
                {canApprove && selected.status === "COMPUTED" && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void runAction("validate", "Payrun validated.")}
                  >
                    <Check className="h-4 w-4" /> Validate
                  </Button>
                )}
                {canApprove && selected.status === "VALIDATED" && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void runAction("mark-paid", "Payrun marked paid.")}
                  >
                    <Banknote className="h-4 w-4" /> Mark Paid
                  </Button>
                )}
              </div>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded bg-[#E2E8F0]">
              <div
                className="h-full rounded bg-pp-primary transition-all"
                style={{ width: `${((currentStep + 1) / LIFECYCLE.length) * 100}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard label="Employees" value={selected.employee_count} />
            <KpiCard label="Gross Amount" value={formatINR(Number(selected.total_gross) || 0)} />
            <KpiCard
              label="Deductions"
              value={formatINR(Number(selected.total_deductions) || 0)}
              tone="warning"
            />
            <KpiCard
              label="Net Payable"
              value={formatINR(Number(selected.total_net) || 0)}
              tone="success"
            />
          </div>

          {warnings.length > 0 && (
            <Section title={`Warnings (${warnings.length})`}>
              <div className="divide-y divide-pp-border-light rounded-md border border-pp-border-light bg-card">
                {warnings.slice(0, 8).map((w, i) => (
                  <div key={i} className="flex items-start gap-2 p-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-pp-warning" />
                    <div className="min-w-0">
                      <div className="t-body text-pp-text">{String(w.message ?? w.code ?? "")}</div>
                      {w.employee_code ? (
                        <div className="t-meta num text-pp-text-muted">
                          {String(w.employee_code)}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section
            title="Processing Steps"
            actions={
              <div className="flex items-center gap-1.5">
                {/* Only offered once the run has produced payslips: a DRAFT
                    run has none, and the endpoint would 404. */}
                {selected.employee_count > 0 && selected.status !== "DRAFT" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleDownloadAllPayslips}
                    disabled={zipping}
                    title="Download every payslip in this payrun as a ZIP of PDFs"
                  >
                    {zipping ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span className="ml-1.5">All payslips (ZIP)</span>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => router.push(`/payslips?payrun=${selected.id}`)}
                >
                  View payslips <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            }
          >
            <div className="divide-y divide-pp-border-light rounded-md border border-pp-border-light bg-card">
              {LIFECYCLE.map((step, index) => {
                const state =
                  index < currentStep ? "completed" : index === currentStep ? "active" : "pending";
                return (
                  <div key={step.status} className="flex items-start gap-3 p-3">
                    <div
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                        state === "completed"
                          ? "bg-pp-success-bg text-pp-success"
                          : state === "active"
                          ? "bg-pp-primary text-white"
                          : "bg-[#F1F5F9] text-pp-text-muted"
                      )}
                    >
                      {state === "completed" ? <Check className="h-3 w-3" /> : index + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="t-body font-medium text-pp-text">{step.title}</div>
                      <div className="t-secondary text-pp-text-secondary">{step.description}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
        </>
      )}

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>New Payrun</SheetTitle>
            <SheetDescription>
              Define the scope and period. Computing then generates a payslip for every
              eligible employee using the contract that applies to this period.
            </SheetDescription>
          </SheetHeader>

          <form
            id="payrun-form"
            onSubmit={(e) => {
              e.preventDefault();
              void createPayrun();
            }}
            className="space-y-3 px-4"
          >
            <Field label="Payrun Name" error={errors.name}>
              <Input
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="e.g. March 2026 Payroll"
              />
            </Field>

            <Field label="Salary Structure" error={errors.salary_structure_id}>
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

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Period Start" error={errors.period_start}>
                <Input
                  value={draft.period_start}
                  onChange={(e) => setDraft((d) => ({ ...d, period_start: e.target.value }))}
                  type="date"
                />
              </Field>
              <Field label="Period End" error={errors.period_end}>
                <Input
                  value={draft.period_end}
                  onChange={(e) => setDraft((d) => ({ ...d, period_end: e.target.value }))}
                  type="date"
                />
              </Field>
            </div>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="payrun-form" disabled={busy}>
              {busy ? "Creating..." : "Create Payrun"}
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
