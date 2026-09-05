"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { INITIAL_SALARY_STRUCTURE } from "@/data/mock-data";
import { RuleDefinition } from "@/types";
import { PageShell, PageHeader, Section, DataTable, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";

export function SalaryStructuresView() {
  const { can } = useAuth();
  const canEdit = can("salary:edit");
  const structure = INITIAL_SALARY_STRUCTURE;
  const [tab, setTab] = useState("earnings");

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
            <Button onClick={() => toast.info("Structure editor opened")}>
              <Plus className="h-4 w-4" /> New Structure
            </Button>
          )
        }
      />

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
    </PageShell>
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
