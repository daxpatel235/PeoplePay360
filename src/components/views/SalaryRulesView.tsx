"use client";

import React, { useState } from "react";
import { Plus, Search } from "lucide-react";
import { INITIAL_SALARY_STRUCTURE } from "@/data/mock-data";
import { RuleDefinition } from "@/types";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";

export function SalaryRulesView() {
  const { can } = useAuth();
  const canEdit = can("salary:edit");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");

  const allRules: RuleDefinition[] = [
    ...INITIAL_SALARY_STRUCTURE.earningsRules,
    ...INITIAL_SALARY_STRUCTURE.deductionRules,
  ];

  const filtered = allRules.filter((r) => {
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
            <Button onClick={() => toast.info("Rule editor opened")}>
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
    </PageShell>
  );
}
