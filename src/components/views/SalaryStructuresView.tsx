"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { Page, SalaryRuleRead, SalaryStructureRead } from "@/types/api";
import { PageShell, PageHeader, Section, DataTable, KpiCard } from "@/components/erp";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { formatINR } from "@/lib/utils";

/**
 * Defaults mirror the payroll engine's seeded rule set
 * (backend/app/seed/__main__.py) so a structure created here computes the
 * same way a payrun would. Percentages and formulas are sent to the backend
 * as real rules - the engine evaluates them at payrun time, so the preview
 * below is an illustration at the given base wage, not a stored amount.
 */
const EMPTY_STRUCTURE_DRAFT = {
  name: "",
  code: "",
  currency: "INR",
  baseWage: "",
  hraPct: "40",
  transportAmount: "3000",
  specialPct: "15",
  pfPct: "12",
  pfCap: "1800",
  profTax: "200",
};

type StructureDraft = typeof EMPTY_STRUCTURE_DRAFT;

const num = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** Illustrative monthly breakdown at the entered base wage. */
function computeStructure(draft: StructureDraft) {
  const basic = num(draft.baseWage);
  const hra = Math.round((basic * num(draft.hraPct)) / 100);
  const transport = num(draft.transportAmount);
  const special = Math.round((basic * num(draft.specialPct)) / 100);
  const gross = basic + hra + transport + special;

  const pf = Math.min(Math.round((basic * num(draft.pfPct)) / 100), num(draft.pfCap));
  const profTax = num(draft.profTax);
  const deductions = pf + profTax;

  return { basic, hra, transport, special, gross, pf, profTax, deductions, net: gross - deductions };
}

/**
 * The rule set posted with a new structure.
 *
 * Sequence, category and computation_type match the backend enums
 * (RuleCategory / ComputationType); the engine runs rules in sequence order
 * and resolves GROSS/NET from the formulas, exactly as the seeded structure
 * does. BASIC is a formula so it prorates by worked days.
 */
function buildRules(draft: StructureDraft) {
  return [
    {
      name: "Basic Salary",
      code: "BASIC",
      category: "BASIC",
      sequence: 10,
      computation_type: "FORMULA",
      formula: "monthly_wage * (worked_days / working_days)",
      taxable: true,
      contributes_to_gross: true,
      contributes_to_net: true,
    },
    {
      name: "House Rent Allowance",
      code: "HRA",
      category: "ALLOWANCE",
      sequence: 20,
      computation_type: "PERCENTAGE",
      percentage: draft.hraPct,
      percentage_base: "basic",
      taxable: true,
      contributes_to_gross: true,
      contributes_to_net: true,
    },
    {
      name: "Transport Allowance",
      code: "TRANSPORT",
      category: "ALLOWANCE",
      sequence: 30,
      computation_type: "FIXED",
      amount: draft.transportAmount,
      taxable: true,
      contributes_to_gross: true,
      contributes_to_net: true,
    },
    {
      name: "Special Allowance",
      code: "SPECIAL",
      category: "ALLOWANCE",
      sequence: 40,
      computation_type: "PERCENTAGE",
      percentage: draft.specialPct,
      percentage_base: "basic",
      taxable: true,
      contributes_to_gross: true,
      contributes_to_net: true,
    },
    {
      name: "Gross Salary",
      code: "GROSS",
      category: "GROSS",
      sequence: 50,
      computation_type: "FORMULA",
      formula: "basic + hra + transport + special",
      taxable: false,
      contributes_to_gross: false,
      contributes_to_net: true,
    },
    {
      name: "Provident Fund",
      code: "PF",
      category: "DEDUCTION",
      sequence: 60,
      computation_type: "FORMULA",
      formula: `min(basic * ${num(draft.pfPct) / 100}, ${num(draft.pfCap)})`,
      taxable: false,
      contributes_to_gross: false,
      contributes_to_net: true,
    },
    {
      name: "Professional Tax",
      code: "PROF_TAX",
      category: "DEDUCTION",
      sequence: 70,
      computation_type: "FIXED",
      amount: draft.profTax,
      taxable: false,
      contributes_to_gross: false,
      contributes_to_net: true,
    },
    {
      name: "Net Salary",
      code: "NET",
      category: "NET",
      sequence: 80,
      computation_type: "FORMULA",
      formula: "gross - pf - prof_tax",
      taxable: false,
      contributes_to_gross: false,
      contributes_to_net: false,
    },
  ];
}

/** Human-readable summary of how a persisted rule computes. */
function describeRule(rule: SalaryRuleRead): string {
  switch (rule.computation_type) {
    case "FIXED":
      return formatINR(Number(rule.amount ?? 0));
    case "PERCENTAGE":
      return `${Number(rule.percentage ?? 0)}% of ${rule.percentage_base ?? "basic"}`;
    case "FORMULA":
      return rule.formula ?? "-";
    default:
      return rule.computation_type;
  }
}

const EARNING_CATEGORIES = new Set(["BASIC", "ALLOWANCE", "GROSS"]);

export function SalaryStructuresView() {
  const { can } = useAuth();
  const canEdit = can("salary:edit");

  const [structures, setStructures] = useState<SalaryStructureRead[]>([]);
  const [structureId, setStructureId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("earnings");

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_STRUCTURE_DRAFT);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Page<SalaryStructureRead>>("/salary-structures", {
        page: 1,
        page_size: 100,
      });
      setStructures(data.items);
      setStructureId((current) =>
        current && data.items.some((s) => s.id === current)
          ? current
          : data.items[0]?.id ?? null
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load structures.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  const structure = useMemo(
    () => structures.find((s) => s.id === structureId) ?? null,
    [structures, structureId]
  );

  const { earnings, deductions } = useMemo(() => {
    const rules = [...(structure?.rules ?? [])].sort((a, b) => a.sequence - b.sequence);
    return {
      earnings: rules.filter((r) => EARNING_CATEGORIES.has(r.category)),
      deductions: rules.filter((r) => !EARNING_CATEGORIES.has(r.category)),
    };
  }, [structure]);

  const openSheet = () => {
    setDraft(EMPTY_STRUCTURE_DRAFT);
    setErrors({});
    setIsOpen(true);
  };

  const preview = computeStructure(draft);

  const submit = async () => {
    const nextErrors: Record<string, string> = {};
    if (!draft.name.trim()) nextErrors.name = "Structure name is required";
    if (!draft.code.trim()) nextErrors.code = "Code is required";
    else if (
      structures.some((s) => s.code.toLowerCase() === draft.code.trim().toLowerCase())
    )
      nextErrors.code = "A structure with this code already exists";

    const wage = Number(draft.baseWage);
    if (!draft.baseWage || Number.isNaN(wage) || wage <= 0)
      nextErrors.baseWage = "Enter a valid base wage";

    const percentFields: [keyof StructureDraft, string][] = [
      ["hraPct", "HRA %"],
      ["specialPct", "Special allowance %"],
      ["pfPct", "Provident fund %"],
    ];
    for (const [field, label] of percentFields) {
      const value = Number(draft[field]);
      if (draft[field] === "" || Number.isNaN(value) || value < 0 || value > 100)
        nextErrors[field] = `${label} must be between 0 and 100`;
    }

    const amountFields: [keyof StructureDraft, string][] = [
      ["transportAmount", "Transport allowance"],
      ["pfCap", "PF cap"],
      ["profTax", "Professional tax"],
    ];
    for (const [field, label] of amountFields) {
      const value = Number(draft[field]);
      if (draft[field] === "" || Number.isNaN(value) || value < 0)
        nextErrors[field] = `${label} must be zero or more`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.post<SalaryStructureRead>("/salary-structures", {
        name: draft.name.trim(),
        code: draft.code.trim().toUpperCase(),
        currency: draft.currency,
        active: true,
        rules: buildRules(draft),
      });
      setIsOpen(false);
      toast.success(`Structure "${created.name}" created with ${created.rule_count} rules.`);
      await load();
      setStructureId(created.id);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to create the structure.");
    } finally {
      setSubmitting(false);
    }
  };

  const ruleColumns: Column<SalaryRuleRead>[] = [
    {
      key: "seq",
      header: "#",
      width: "56px",
      numeric: true,
      render: (r) => <span className="num text-pp-text-muted">{r.sequence}</span>,
    },
    {
      key: "code",
      header: "Code",
      width: "120px",
      render: (r) => <span className="num font-medium">{r.code}</span>,
    },
    { key: "name", header: "Component", render: (r) => r.name },
    { key: "category", header: "Category", hideBelow: "md", render: (r) => r.category },
    {
      key: "computation",
      header: "Computation",
      hideBelow: "md",
      render: (r) => r.computation_type,
    },
    {
      key: "logic",
      header: "Logic",
      hideBelow: "lg",
      render: (r) => (
        <span className="num text-pp-text-secondary">{describeRule(r)}</span>
      ),
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Salary Structures"
        description="Compensation templates assigned to employees and applied during payruns."
        actions={
          canEdit && (
            <Button onClick={openSheet}>
              <Plus className="h-4 w-4" /> New Structure
            </Button>
          )
        }
      />

      {structures.length > 0 && (
        <Select
          value={structureId ?? undefined}
          onValueChange={(v) => v && setStructureId(v)}
        >
          <SelectTrigger className="w-[280px]">
            <SelectValue placeholder="Select a structure" />
          </SelectTrigger>
          <SelectContent>
            {structures.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name} ({s.code})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {structure === null ? (
        <div className="rounded-md border border-pp-border-light bg-card p-10 text-center t-secondary text-pp-text-muted">
          {loading ? "Loading structures..." : "No salary structures yet"}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard label="Total Rules" value={structure.rule_count} />
            <KpiCard label="Earnings" value={earnings.length} tone="success" />
            <KpiCard label="Deductions" value={deductions.length} tone="warning" />
            <KpiCard
              label="Status"
              value={structure.active ? "Active" : "Inactive"}
              tone={structure.active ? "success" : "default"}
            />
          </div>

          <div className="rounded-md border border-pp-border-light bg-card p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Detail label="Structure Name" value={structure.name} />
              <Detail label="Code" value={structure.code} mono />
              <Detail label="Currency" value={structure.currency} />
              <Detail label="Description" value={structure.description ?? "-"} />
            </div>
          </div>

          <Section title="Salary Components">
            <Tabs value={tab} onValueChange={(v) => setTab(v ?? "earnings")}>
              <TabsList>
                <TabsTrigger value="earnings">Earnings ({earnings.length})</TabsTrigger>
                <TabsTrigger value="deductions">
                  Deductions ({deductions.length})
                </TabsTrigger>
              </TabsList>
              <TabsContent value="earnings" className="mt-3">
                <DataTable
                  columns={ruleColumns}
                  rows={earnings}
                  getRowId={(r) => r.id}
                  emptyMessage="No earning components"
                />
              </TabsContent>
              <TabsContent value="deductions" className="mt-3">
                <DataTable
                  columns={ruleColumns}
                  rows={deductions}
                  getRowId={(r) => r.id}
                  emptyMessage="No deduction components"
                />
              </TabsContent>
            </Tabs>
          </Section>
        </>
      )}

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>New Structure</SheetTitle>
            <SheetDescription>
              Creates the standard rule set. The payroll engine evaluates these rules
              at payrun time, so the breakdown below is an illustration at the base
              wage you enter, not a stored amount.
            </SheetDescription>
          </SheetHeader>

          <form
            id="structure-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-3 px-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Structure Name" error={errors.name}>
                <Input
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="e.g. Manager Monthly"
                />
              </Field>
              <Field label="Code" error={errors.code}>
                <Input
                  value={draft.code}
                  onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))}
                  placeholder="e.g. MGR-M"
                  className="num"
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Currency">
                <Select
                  value={draft.currency}
                  onValueChange={(v) => v && setDraft((d) => ({ ...d, currency: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INR">INR</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Preview Base Wage" error={errors.baseWage}>
                <Input
                  value={draft.baseWage}
                  onChange={(e) => setDraft((d) => ({ ...d, baseWage: e.target.value }))}
                  type="number"
                  min={0}
                  placeholder="0"
                  className="num"
                />
              </Field>
            </div>

            <fieldset className="space-y-3 border-t border-pp-border-light pt-4">
              <legend className="t-subsection text-pp-text">Earnings</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="HRA (% of basic)" error={errors.hraPct}>
                  <RateInput
                    value={draft.hraPct}
                    onChange={(v) => setDraft((d) => ({ ...d, hraPct: v }))}
                    suffix="%"
                  />
                </Field>
                <Field label="Special Allowance (% of basic)" error={errors.specialPct}>
                  <RateInput
                    value={draft.specialPct}
                    onChange={(v) => setDraft((d) => ({ ...d, specialPct: v }))}
                    suffix="%"
                  />
                </Field>
                <Field label="Transport Allowance (flat)" error={errors.transportAmount}>
                  <RateInput
                    value={draft.transportAmount}
                    onChange={(v) => setDraft((d) => ({ ...d, transportAmount: v }))}
                    suffix="₹"
                  />
                </Field>
              </div>
            </fieldset>

            <fieldset className="space-y-3 border-t border-pp-border-light pt-4">
              <legend className="t-subsection text-pp-text">Employee Deductions</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Provident Fund (% of basic)" error={errors.pfPct}>
                  <RateInput
                    value={draft.pfPct}
                    onChange={(v) => setDraft((d) => ({ ...d, pfPct: v }))}
                    suffix="%"
                  />
                </Field>
                <Field label="PF Monthly Cap" error={errors.pfCap}>
                  <RateInput
                    value={draft.pfCap}
                    onChange={(v) => setDraft((d) => ({ ...d, pfCap: v }))}
                    suffix="₹"
                  />
                </Field>
                <Field label="Professional Tax (flat)" error={errors.profTax}>
                  <RateInput
                    value={draft.profTax}
                    onChange={(v) => setDraft((d) => ({ ...d, profTax: v }))}
                    suffix="₹"
                  />
                </Field>
              </div>
            </fieldset>

            <div className="space-y-2 rounded-md border border-pp-border-light bg-pp-primary-light/40 p-3">
              <div className="t-subsection text-pp-text">Illustrative Monthly Breakdown</div>
              <PreviewRow label="Basic" value={preview.basic} />
              <PreviewRow label={`HRA (${draft.hraPct || 0}%)`} value={preview.hra} />
              <PreviewRow label="Transport" value={preview.transport} />
              <PreviewRow label={`Special (${draft.specialPct || 0}%)`} value={preview.special} />
              <PreviewRow label="Gross" value={preview.gross} strong />
              <PreviewRow label="PF" value={-preview.pf} />
              <PreviewRow label="Professional Tax" value={-preview.profTax} />
              <PreviewRow label="Net Pay (monthly)" value={preview.net} strong />
            </div>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="structure-form" disabled={submitting}>
              {submitting ? "Creating..." : "Create Structure"}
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

function RateInput({
  value,
  onChange,
  suffix,
}: {
  value: string;
  onChange: (v: string) => void;
  suffix: string;
}) {
  return (
    <div className="relative">
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        type="number"
        min={0}
        step="any"
        className="num pr-7"
      />
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 t-meta text-pp-text-muted">
        {suffix}
      </span>
    </div>
  );
}

function PreviewRow({
  label,
  value,
  strong,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className={"t-meta " + (strong ? "font-medium text-pp-text" : "text-pp-text-muted")}>
        {label}
      </span>
      <span className={"t-meta num " + (strong ? "font-medium text-pp-text" : "text-pp-text-secondary")}>
        {formatINR(value)}
      </span>
    </div>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="t-meta text-pp-text-muted">{label}</div>
      <div className={"t-body text-pp-text " + (mono ? "num" : "")}>{value}</div>
    </div>
  );
}
