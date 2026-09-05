"use client";

import React, { useState } from "react";
import { Plus, Search } from "lucide-react";
import { INITIAL_SALARY_STRUCTURE } from "@/data/mock-data";
import { RuleDefinition } from "@/types";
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
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";

const PARADIGMS: RuleDefinition["paradigm"][] = [
  "Anchor",
  "Fixed Base",
  "Percentage",
  "Fixed Amount",
  "Formula",
  "Slab Table",
  "Dynamic Engine",
];

const EMPTY_RULE = {
  name: "",
  code: "",
  type: "earning" as RuleDefinition["type"],
  paradigm: "Fixed Amount" as RuleDefinition["paradigm"],
  logicDescription: "",
  computedAmount: "",
};

export function SalaryRulesView() {
  const { can } = useAuth();
  const canEdit = can("salary:edit");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  const [rules, setRules] = useState<RuleDefinition[]>([
    ...INITIAL_SALARY_STRUCTURE.earningsRules,
    ...INITIAL_SALARY_STRUCTURE.deductionRules,
  ]);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_RULE);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const openSheet = () => {
    setDraft(EMPTY_RULE);
    setErrors({});
    setIsOpen(true);
  };

  const submit = () => {
    const nextErrors: Record<string, string> = {};
    if (!draft.name.trim()) nextErrors.name = "Rule name is required";
    if (!draft.code.trim()) nextErrors.code = "Code is required";
    else if (rules.some((r) => r.code.toLowerCase() === draft.code.trim().toLowerCase()))
      nextErrors.code = "A rule with this code already exists";
    if (!draft.logicDescription.trim()) nextErrors.logicDescription = "Describe the computation logic";
    const amount = Number(draft.computedAmount);
    if (!draft.computedAmount || Number.isNaN(amount) || amount < 0)
      nextErrors.computedAmount = "Enter a valid amount";

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const rule: RuleDefinition = {
      id: `RULE-${draft.type === "earning" ? "EARN" : "DED"}-${Date.now()}`,
      name: draft.name.trim(),
      code: draft.code.trim().toUpperCase(),
      type: draft.type,
      paradigm: draft.paradigm,
      logicDescription: draft.logicDescription.trim(),
      computedAmount: amount,
      editable: true,
    };

    setRules((prev) => [rule, ...prev]);
    setIsOpen(false);
    toast.success(`Rule "${rule.name}" created`);
  };

  const filtered = rules.filter((r) => {
    const q = query.trim().toLowerCase();
    const matchQ = !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q);
    return matchQ && (type === "all" || r.type === type);
  });

  const columns: Column<RuleDefinition>[] = [
    { key: "code", header: "Code", width: "120px", render: (r) => <span className="num font-medium">{r.code}</span> },
    { key: "name", header: "Rule Name", render: (r) => r.name },
    {
      key: "type",
      header: "Type",
      width: "110px",
      render: (r) => (
        <StatusBadge
          status={r.type === "earning" ? "Earning" : "Deduction"}
          tone={r.type === "earning" ? "success" : "warning"}
        />
      ),
    },
    { key: "paradigm", header: "Computation", hideBelow: "md", render: (r) => r.paradigm },
    {
      key: "logic",
      header: "Logic",
      hideBelow: "lg",
      render: (r) => <span className="num text-pp-text-secondary">{r.logicDescription}</span>,
    },
    {
      key: "authority",
      header: "Authority",
      hideBelow: "xl",
      render: (r) => r.statuteAuthority ?? r.taxClassification ?? "-",
    },
    { key: "amount", header: "Amount", numeric: true, render: (r) => formatINR(r.computedAmount) },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Salary Rules"
        description="Computation rules applied during payrun processing."
        actions={
          canEdit && (
            <Button onClick={openSheet}>
              <Plus className="h-4 w-4" /> New Rule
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
            placeholder="Search rule name or code"
            className="pl-8"
          />
        </div>
        <Select value={type} onValueChange={(v) => setType(v ?? "all")}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="earning">Earnings</SelectItem>
            <SelectItem value="deduction">Deductions</SelectItem>
          </SelectContent>
        </Select>
        <span className="ml-auto t-meta text-pp-text-muted">{filtered.length} rules</span>
      </Toolbar>

      <DataTable columns={columns} rows={filtered} getRowId={(r) => r.id} emptyMessage="No rules found" />

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>New Rule</SheetTitle>
            <SheetDescription>
              Define a computation rule to apply during payrun processing.
            </SheetDescription>
          </SheetHeader>

          <form
            id="rule-form"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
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
                  placeholder="e.g. SP-ALLOW"
                  className="num"
                />
              </Field>
              <Field label="Type">
                <Select
                  value={draft.type}
                  onValueChange={(v) => v && setDraft((d) => ({ ...d, type: v as RuleDefinition["type"] }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="earning">Earning</SelectItem>
                    <SelectItem value="deduction">Deduction</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Computation">
                <Select
                  value={draft.paradigm}
                  onValueChange={(v) =>
                    v && setDraft((d) => ({ ...d, paradigm: v as RuleDefinition["paradigm"] }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PARADIGMS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field label="Logic Description" error={errors.logicDescription}>
              <Input
                value={draft.logicDescription}
                onChange={(e) => setDraft((d) => ({ ...d, logicDescription: e.target.value }))}
                placeholder="e.g. 10% of base wage, capped at ₹5,000"
              />
            </Field>
            <Field label="Monthly Amount" error={errors.computedAmount}>
              <Input
                value={draft.computedAmount}
                onChange={(e) => setDraft((d) => ({ ...d, computedAmount: e.target.value }))}
                type="number"
                min={0}
                placeholder="0"
                className="num"
              />
            </Field>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="rule-form">
              Create Rule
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
