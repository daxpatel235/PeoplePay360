"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { INITIAL_SALARY_STRUCTURE } from "@/data/mock-data";
import { RuleDefinition, SalaryStructure } from "@/types";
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
import { toast } from "sonner";

/**
 * Defaults mirror the payroll engine's seeded rule set
 * (backend/app/seed/__main__.py) so a structure created here computes the
 * same way a payrun would.
 */
const EMPTY_STRUCTURE_DRAFT = {
  name: "",
  code: "",
  schedule: "Standard 40h/week (Mon-Fri)",
  currency: "INR",
  baseWage: "",
  // Earnings
  hraPct: "40",
  transportAmount: "3000",
  specialPct: "15",
  // Deductions
  pfPct: "12",
  pfCap: "1800",
  profTax: "200",
  tdsPct: "10",
  tdsExemption: "75000",
  // Employer contributions - part of CTC but not of net pay
  employerPfPct: "12",
  gratuityPct: "4.81",
};

type StructureDraft = typeof EMPTY_STRUCTURE_DRAFT;

const num = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Single source of truth for the sheet: the live preview and the rules
 * written on submit both come from here, so what you see is what you get.
 */
function computeStructure(draft: StructureDraft) {
  const basic = num(draft.baseWage);
  const hra = Math.round((basic * num(draft.hraPct)) / 100);
  const transport = num(draft.transportAmount);
  const special = Math.round((basic * num(draft.specialPct)) / 100);
  const gross = basic + hra + transport + special;

  const pf = Math.min(Math.round((basic * num(draft.pfPct)) / 100), num(draft.pfCap));
  const profTax = num(draft.profTax);
  const tds = Math.max(Math.round(((gross - num(draft.tdsExemption)) * num(draft.tdsPct)) / 100), 0);
  const deductions = pf + profTax + tds;

  const employerPf = Math.min(Math.round((basic * num(draft.employerPfPct)) / 100), num(draft.pfCap));
  const gratuity = Math.round((basic * num(draft.gratuityPct)) / 100);

  return {
    basic,
    hra,
    transport,
    special,
    gross,
    pf,
    profTax,
    tds,
    deductions,
    net: gross - deductions,
    employerPf,
    gratuity,
    /** CTC is gross plus what the employer pays on top, not net. */
    monthlyCtc: gross + employerPf + gratuity,
    annualCtc: (gross + employerPf + gratuity) * 12,
  };
}

function buildRules(draft: StructureDraft, c: ReturnType<typeof computeStructure>) {
  const stamp = Date.now();
  const earningsRules: RuleDefinition[] = [
    {
      id: `RULE-EARN-BASIC-${stamp}`,
      name: "Basic Salary",
      code: "BASIC",
      type: "earning",
      paradigm: "Anchor",
      logicDescription: "Fixed Base - Direct Variable",
      taxClassification: "Fully Taxable",
      computedAmount: c.basic,
    },
    {
      id: `RULE-EARN-HRA-${stamp}`,
      name: "House Rent Allowance (HRA)",
      code: "HRA",
      type: "earning",
      paradigm: "Percentage",
      logicDescription: `${draft.hraPct}% of BASIC`,
      taxClassification: "Partial Exemption",
      computedAmount: c.hra,
    },
    {
      id: `RULE-EARN-TRA-${stamp}`,
      name: "Transport Allowance",
      code: "TRA",
      type: "earning",
      paradigm: "Fixed Amount",
      logicDescription: `Flat Nominal ${formatINR(c.transport)}`,
      taxClassification: "Fully Taxable",
      computedAmount: c.transport,
    },
    {
      id: `RULE-EARN-SPEC-${stamp}`,
      name: "Special Allowance",
      code: "SPEC",
      type: "earning",
      paradigm: "Formula",
      logicDescription: `(BASIC * ${(num(draft.specialPct) / 100).toFixed(2)})`,
      taxClassification: "Fully Taxable",
      computedAmount: c.special,
    },
  ];

  const deductionRules: RuleDefinition[] = [
    {
      id: `RULE-DED-PF-${stamp}`,
      name: "Provident Fund (PF)",
      code: "PF_EMP",
      type: "deduction",
      paradigm: "Formula",
      logicDescription: `${draft.pfPct}% BASIC (Capped ${formatINR(num(draft.pfCap))})`,
      statuteAuthority: "EPFO India",
      computedAmount: c.pf,
    },
    {
      id: `RULE-DED-PT-${stamp}`,
      name: "Professional Tax",
      code: "PROF_TAX",
      type: "deduction",
      paradigm: "Slab Table",
      logicDescription: "State Slab",
      statuteAuthority: "State Rev",
      computedAmount: c.profTax,
    },
    {
      id: `RULE-DED-TDS-${stamp}`,
      name: "Income Tax (TDS)",
      code: "TDS",
      type: "deduction",
      paradigm: "Dynamic Engine",
      logicDescription: `${draft.tdsPct}% on GROSS above ${formatINR(num(draft.tdsExemption))}`,
      statuteAuthority: "ITD 192B",
      computedAmount: c.tds,
    },
  ];

  return { earningsRules, deductionRules };
}

export function SalaryStructuresView() {
  const { can } = useAuth();
  const canEdit = can("salary:edit");
  const [structures, setStructures] = useState<SalaryStructure[]>([INITIAL_SALARY_STRUCTURE]);
  const [structureId, setStructureId] = useState(INITIAL_SALARY_STRUCTURE.id);
  const structure = structures.find((s) => s.id === structureId) ?? structures[0];
  const [tab, setTab] = useState("earnings");
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_STRUCTURE_DRAFT);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const openSheet = () => {
    setDraft(EMPTY_STRUCTURE_DRAFT);
    setErrors({});
    setIsOpen(true);
  };

  const preview = computeStructure(draft);

  const submit = () => {
    const nextErrors: Record<string, string> = {};
    if (!draft.name.trim()) nextErrors.name = "Structure name is required";
    if (!draft.code.trim()) nextErrors.code = "Code is required";
    else if (structures.some((s) => s.code.toLowerCase() === draft.code.trim().toLowerCase()))
      nextErrors.code = "A structure with this code already exists";

    const wage = Number(draft.baseWage);
    if (!draft.baseWage || Number.isNaN(wage) || wage <= 0)
      nextErrors.baseWage = "Enter a valid base wage";

    const percentFields: [keyof StructureDraft, string][] = [
      ["hraPct", "HRA %"],
      ["specialPct", "Special allowance %"],
      ["pfPct", "Employee PF %"],
      ["tdsPct", "TDS %"],
      ["employerPfPct", "Employer PF %"],
      ["gratuityPct", "Gratuity %"],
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
      ["tdsExemption", "TDS exemption"],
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

    const computed = computeStructure(draft);
    const { earningsRules, deductionRules } = buildRules(draft, computed);

    const newStructure: SalaryStructure = {
      id: `STR-${draft.code.trim().toUpperCase()}-${Date.now()}`,
      name: draft.name.trim(),
      code: draft.code.trim().toUpperCase(),
      schedule: draft.schedule,
      currency: draft.currency,
      revision: "SEC-01 // DRAFT",
      baseWage: wage,
      earningsRules,
      deductionRules,
    };

    setStructures((prev) => [newStructure, ...prev]);
    setStructureId(newStructure.id);
    setIsOpen(false);
    toast.success(
      `Structure "${newStructure.name}" created - ${formatINR(computed.annualCtc)} annual CTC`
    );
  };

  const grossEarnings = structure.earningsRules.reduce((s, r) => s + r.computedAmount, 0);
  const totalDeductions = structure.deductionRules.reduce((s, r) => s + r.computedAmount, 0);
  const netPay = grossEarnings - totalDeductions;

  const ruleColumns: Column<RuleDefinition>[] = [
    { key: "code", header: "Code", width: "120px", render: (r) => <span className="num font-medium">{r.code}</span> },
    { key: "name", header: "Component", render: (r) => r.name },
    { key: "paradigm", header: "Computation", hideBelow: "md", render: (r) => r.paradigm },
    {
      key: "logic",
      header: "Logic",
      hideBelow: "lg",
      render: (r) => <span className="num text-pp-text-secondary">{r.logicDescription}</span>,
    },
    { key: "amount", header: "Monthly Amount", numeric: true, render: (r) => formatINR(r.computedAmount) },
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

      {structures.length > 1 && (
        <Select value={structureId} onValueChange={(v) => v && setStructureId(v)}>
          <SelectTrigger className="w-[260px]">
            <SelectValue />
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

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Base Wage" value={formatINR(structure.baseWage)} hint="Monthly anchor" />
        <KpiCard label="Gross Earnings" value={formatINR(grossEarnings)} tone="success" />
        <KpiCard label="Total Deductions" value={formatINR(totalDeductions)} tone="warning" />
        <KpiCard label="Net Pay" value={formatINR(netPay)} hint="Per month" />
      </div>

      <div className="rounded-md border border-pp-border-light bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Detail label="Structure Name" value={structure.name} />
          <Detail label="Code" value={structure.code} mono />
          <Detail label="Schedule" value={structure.schedule} />
          <Detail label="Currency" value={structure.currency} />
        </div>
      </div>

      <Section title="Salary Components">
        <Tabs value={tab} onValueChange={(v) => setTab(v ?? "earnings")}>
          <TabsList>
            <TabsTrigger value="earnings">
              Earnings ({structure.earningsRules.length})
            </TabsTrigger>
            <TabsTrigger value="deductions">
              Deductions ({structure.deductionRules.length})
            </TabsTrigger>
          </TabsList>
          <TabsContent value="earnings" className="mt-3">
            <DataTable
              columns={ruleColumns}
              rows={structure.earningsRules}
              getRowId={(r) => r.id}
              emptyMessage="No earning components"
            />
          </TabsContent>
          <TabsContent value="deductions" className="mt-3">
            <DataTable
              columns={ruleColumns}
              rows={structure.deductionRules}
              getRowId={(r) => r.id}
              emptyMessage="No deduction components"
            />
          </TabsContent>
        </Tabs>
      </Section>

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>New Structure</SheetTitle>
            <SheetDescription>
              Create a compensation template to assign to employees.
            </SheetDescription>
          </SheetHeader>

          <form
            id="structure-form"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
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
              <Field label="Schedule">
                <Input
                  value={draft.schedule}
                  onChange={(e) => setDraft((d) => ({ ...d, schedule: e.target.value }))}
                />
              </Field>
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
            </div>
            <Field label="Base Wage (Basic, monthly)" error={errors.baseWage}>
              <Input
                value={draft.baseWage}
                onChange={(e) => setDraft((d) => ({ ...d, baseWage: e.target.value }))}
                type="number"
                min={0}
                placeholder="0"
                className="num"
              />
            </Field>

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
                <Field label="TDS (% above exemption)" error={errors.tdsPct}>
                  <RateInput
                    value={draft.tdsPct}
                    onChange={(v) => setDraft((d) => ({ ...d, tdsPct: v }))}
                    suffix="%"
                  />
                </Field>
                <Field label="TDS Exemption (on monthly gross)" error={errors.tdsExemption}>
                  <RateInput
                    value={draft.tdsExemption}
                    onChange={(v) => setDraft((d) => ({ ...d, tdsExemption: v }))}
                    suffix="₹"
                  />
                </Field>
              </div>
            </fieldset>

            <fieldset className="space-y-3 border-t border-pp-border-light pt-4">
              <legend className="t-subsection text-pp-text">Employer Cost (CTC only)</legend>
              <p className="t-meta text-pp-text-muted">
                Paid by the employer on top of gross. Counts toward CTC, not net pay.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Employer PF (% of basic)" error={errors.employerPfPct}>
                  <RateInput
                    value={draft.employerPfPct}
                    onChange={(v) => setDraft((d) => ({ ...d, employerPfPct: v }))}
                    suffix="%"
                  />
                </Field>
                <Field label="Gratuity (% of basic)" error={errors.gratuityPct}>
                  <RateInput
                    value={draft.gratuityPct}
                    onChange={(v) => setDraft((d) => ({ ...d, gratuityPct: v }))}
                    suffix="%"
                  />
                </Field>
              </div>
            </fieldset>

            <div className="space-y-2 rounded-md border border-pp-border-light bg-pp-primary-light/40 p-3">
              <div className="t-subsection text-pp-text">Live Breakdown</div>
              <PreviewRow label="Basic" value={preview.basic} />
              <PreviewRow label={`HRA (${draft.hraPct || 0}%)`} value={preview.hra} />
              <PreviewRow label="Transport" value={preview.transport} />
              <PreviewRow label={`Special (${draft.specialPct || 0}%)`} value={preview.special} />
              <PreviewRow label="Gross" value={preview.gross} strong />
              <PreviewRow label="PF" value={-preview.pf} />
              <PreviewRow label="Professional Tax" value={-preview.profTax} />
              <PreviewRow label="TDS" value={-preview.tds} />
              <PreviewRow label="Net Pay (monthly)" value={preview.net} strong />
              <div className="border-t border-pp-border-light pt-2">
                <PreviewRow label="Employer PF" value={preview.employerPf} />
                <PreviewRow label="Gratuity" value={preview.gratuity} />
                <PreviewRow label="Monthly CTC" value={preview.monthlyCtc} strong />
                <PreviewRow label="Annual CTC" value={preview.annualCtc} strong />
              </div>
            </div>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="structure-form">
              Create Structure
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
