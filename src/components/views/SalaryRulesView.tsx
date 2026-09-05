"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { Page, SalaryRuleRead, SalaryStructureRead } from "@/types/api";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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

/** Backend RuleCategory. Earnings add to pay; deductions subtract from it. */
const CATEGORIES = [
  "BASIC",
  "ALLOWANCE",
  "GROSS",
  "DEDUCTION",
  "CONTRIBUTION",
  "NET",
] as const;

const EARNING_CATEGORIES = new Set(["BASIC", "ALLOWANCE", "GROSS"]);

const COMPUTATION_TYPES = ["FIXED", "PERCENTAGE", "FORMULA"] as const;

/**
 * Variables a formula may reference, for the form's inline hint. Rule outputs
 * are addressed by their own code in lower case (BASIC -> `basic`), which is
 * how the engine seeds them - see backend/app/engines/payroll.py.
 */
const FORMULA_HINT =
  "Available: monthly_wage, working_days, worked_days, overtime_hours, plus any " +
  "earlier rule by its lower-case code (basic, hra, gross). Functions: min, max, round, abs.";

const EMPTY_RULE = {
  name: "",
  code: "",
  category: "ALLOWANCE" as (typeof CATEGORIES)[number],
  sequence: "50",
  computation_type: "FIXED" as (typeof COMPUTATION_TYPES)[number],
  amount: "",
  percentage: "",
  percentage_base: "basic",
  formula: "",
  description: "",
  taxable: true,
};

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

export function SalaryRulesView() {
  const { can } = useAuth();
  const canEdit = can("salary:edit");

  const [structures, setStructures] = useState<SalaryStructureRead[]>([]);
  const [structureId, setStructureId] = useState<string | null>(null);
  const [rules, setRules] = useState<SalaryRuleRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_RULE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const loadStructures = useCallback(async () => {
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
    }
  }, []);

  useEffect(() => {
    (async () => {
      await loadStructures();
    })();
  }, [loadStructures]);

  const loadRules = useCallback(async () => {
    if (!structureId) {
      setRules([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.get<SalaryRuleRead[]>(
        `/salary-structures/${structureId}/rules`
      );
      setRules(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load rules.");
    } finally {
      setLoading(false);
    }
  }, [structureId]);

  useEffect(() => {
    (async () => {
      await loadRules();
    })();
  }, [loadRules]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rules
      .filter((r) => {
        const matchQ =
          !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q);
        const isEarning = EARNING_CATEGORIES.has(r.category);
        const matchKind =
          kind === "all" ||
          (kind === "earning" && isEarning) ||
          (kind === "deduction" && !isEarning);
        return matchQ && matchKind;
      })
      .sort((a, b) => a.sequence - b.sequence);
  }, [rules, query, kind]);

  const openSheet = () => {
    // Default the sequence past the last rule so a new one runs last unless
    // the user moves it: order decides what a later formula can reference.
    const nextSequence =
      rules.length > 0 ? Math.max(...rules.map((r) => r.sequence)) + 10 : 10;
    setDraft({ ...EMPTY_RULE, sequence: String(nextSequence) });
    setErrors({});
    setIsOpen(true);
  };

  const submit = async () => {
    if (!structureId) return;

    const nextErrors: Record<string, string> = {};
    if (!draft.name.trim()) nextErrors.name = "Rule name is required";
    if (!draft.code.trim()) nextErrors.code = "Code is required";
    else if (rules.some((r) => r.code.toLowerCase() === draft.code.trim().toLowerCase()))
      nextErrors.code = "A rule with this code already exists in this structure";

    const sequence = Number(draft.sequence);
    if (!Number.isInteger(sequence) || sequence < 0)
      nextErrors.sequence = "Sequence must be a whole number";

    if (draft.computation_type === "FIXED") {
      const amount = Number(draft.amount);
      if (draft.amount === "" || Number.isNaN(amount) || amount < 0)
        nextErrors.amount = "Enter a valid amount";
    } else if (draft.computation_type === "PERCENTAGE") {
      const pct = Number(draft.percentage);
      if (draft.percentage === "" || Number.isNaN(pct) || pct < 0 || pct > 100)
        nextErrors.percentage = "Percentage must be between 0 and 100";
      if (!draft.percentage_base.trim())
        nextErrors.percentage_base = "Name the rule this percentage applies to";
    } else if (!draft.formula.trim()) {
      nextErrors.formula = "Enter a formula";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await api.post<SalaryRuleRead>(`/salary-structures/${structureId}/rules`, {
        name: draft.name.trim(),
        code: draft.code.trim().toUpperCase(),
        category: draft.category,
        sequence,
        computation_type: draft.computation_type,
        amount: draft.computation_type === "FIXED" ? draft.amount : null,
        percentage: draft.computation_type === "PERCENTAGE" ? draft.percentage : null,
        percentage_base:
          draft.computation_type === "PERCENTAGE"
            ? draft.percentage_base.trim().toLowerCase()
            : null,
        formula: draft.computation_type === "FORMULA" ? draft.formula.trim() : null,
        description: draft.description.trim() || null,
        active: true,
        taxable: draft.taxable,
        contributes_to_gross: draft.category === "BASIC" || draft.category === "ALLOWANCE",
        contributes_to_net: draft.category !== "NET",
      });
      setIsOpen(false);
      toast.success(`Rule "${draft.name.trim()}" created.`);
      await Promise.all([loadRules(), loadStructures()]);
    } catch (err) {
      // A bad formula is rejected by the engine's validator with a specific
      // message (unknown variable, disallowed function) - surface it as-is.
      toast.error(err instanceof ApiError ? err.message : "Failed to create the rule.");
    } finally {
      setSubmitting(false);
    }
  };

  const columns: Column<SalaryRuleRead>[] = [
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
    { key: "name", header: "Rule Name", render: (r) => r.name },
    {
      key: "kind",
      header: "Type",
      width: "110px",
      render: (r) => {
        const isEarning = EARNING_CATEGORIES.has(r.category);
        return (
          <StatusBadge
            status={isEarning ? "Earning" : "Deduction"}
            tone={isEarning ? "success" : "warning"}
          />
        );
      },
    },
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
      render: (r) => <span className="num text-pp-text-secondary">{describeRule(r)}</span>,
    },
    {
      key: "status",
      header: "Status",
      width: "90px",
      render: (r) => <StatusBadge status={r.active ? "Active" : "Inactive"} />,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Salary Rules"
        description="Computation rules applied during payrun processing, in sequence order."
        actions={
          canEdit &&
          structureId && (
            <Button onClick={openSheet}>
              <Plus className="h-4 w-4" /> New Rule
            </Button>
          )
        }
      />

      <Toolbar>
        <Select
          value={structureId ?? undefined}
          onValueChange={(v) => v && setStructureId(v)}
        >
          <SelectTrigger className="w-[240px]">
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
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search rule name or code"
            className="pl-8"
          />
        </div>
        <Select value={kind} onValueChange={(v) => setKind(v ?? "all")}>
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="earning">Earnings</SelectItem>
            <SelectItem value="deduction">Deductions</SelectItem>
          </SelectContent>
        </Select>
        <span className="ml-auto t-meta text-pp-text-muted">
          {loading ? "Loading..." : `${filtered.length} rule${filtered.length === 1 ? "" : "s"}`}
        </span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(r) => r.id}
        emptyMessage={
          loading
            ? "Loading rules..."
            : structures.length === 0
            ? "Create a salary structure first"
            : "No rules found"
        }
      />

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>New Rule</SheetTitle>
            <SheetDescription>
              Added to{" "}
              <span className="font-medium">
                {structures.find((s) => s.id === structureId)?.name ?? "this structure"}
              </span>
              . Rules run in sequence order, so a formula can only reference rules
              with a lower sequence.
            </SheetDescription>
          </SheetHeader>

          <form
            id="rule-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-3 px-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Rule Name" error={errors.name}>
                <Input
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="e.g. Special Allowance"
                />
              </Field>
              <Field label="Code" error={errors.code}>
                <Input
                  value={draft.code}
                  onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))}
                  placeholder="e.g. SPECIAL"
                  className="num"
                />
              </Field>
              <Field label="Category">
                <Select
                  value={draft.category}
                  onValueChange={(v) =>
                    v && setDraft((d) => ({ ...d, category: v as typeof d.category }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Sequence" error={errors.sequence}>
                <Input
                  value={draft.sequence}
                  onChange={(e) => setDraft((d) => ({ ...d, sequence: e.target.value }))}
                  type="number"
                  min={0}
                  className="num"
                />
              </Field>
            </div>

            <Field label="Computation">
              <Select
                value={draft.computation_type}
                onValueChange={(v) =>
                  v &&
                  setDraft((d) => ({
                    ...d,
                    computation_type: v as typeof d.computation_type,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMPUTATION_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t.charAt(0) + t.slice(1).toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            {draft.computation_type === "FIXED" && (
              <Field label="Amount" error={errors.amount}>
                <Input
                  value={draft.amount}
                  onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
                  type="number"
                  min={0}
                  placeholder="0"
                  className="num"
                />
              </Field>
            )}

            {draft.computation_type === "PERCENTAGE" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Percentage" error={errors.percentage}>
                  <Input
                    value={draft.percentage}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, percentage: e.target.value }))
                    }
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    className="num"
                  />
                </Field>
                <Field label="Of (rule code)" error={errors.percentage_base}>
                  <Input
                    value={draft.percentage_base}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, percentage_base: e.target.value }))
                    }
                    placeholder="basic"
                    className="num"
                  />
                </Field>
              </div>
            )}

            {draft.computation_type === "FORMULA" && (
              <Field label="Formula" error={errors.formula}>
                <Input
                  value={draft.formula}
                  onChange={(e) => setDraft((d) => ({ ...d, formula: e.target.value }))}
                  placeholder="min(basic * 0.12, 1800)"
                  className="num"
                />
                <p className="t-meta text-pp-text-muted">{FORMULA_HINT}</p>
              </Field>
            )}

            <Field label="Description">
              <Textarea
                value={draft.description}
                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                placeholder="What this rule is for, and any statutory reference"
              />
            </Field>

            <label className="flex items-center gap-2 t-secondary text-pp-text">
              <input
                type="checkbox"
                checked={draft.taxable}
                onChange={(e) => setDraft((d) => ({ ...d, taxable: e.target.checked }))}
                className="h-3.5 w-3.5 accent-pp-primary"
              />
              Taxable
            </label>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="rule-form" disabled={submitting}>
              {submitting ? "Creating..." : "Create Rule"}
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
