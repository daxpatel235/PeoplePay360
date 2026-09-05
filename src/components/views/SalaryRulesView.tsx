"use client";

import React, { useState } from "react";
import {
  Calculator,
  Search,
  CheckCircle2,
  Lock,
  ArrowRight,
  Code,
  ShieldCheck,
  Zap,
} from "lucide-react";

interface RuleItem {
  id: string;
  code: string;
  name: string;
  type: "Earning" | "Deduction" | "Statutory";
  sequence: number;
  formula: string;
  authority: string;
  isLocked: boolean;
}

const ALL_RULES: RuleItem[] = [
  { id: "R01", code: "BASIC", name: "Base Fixed Wage", type: "Earning", sequence: 10, formula: "CONTRACT_BASE / 12", authority: "Company Contract", isLocked: true },
  { id: "R02", code: "HRA", name: "House Rent Allowance", type: "Earning", sequence: 20, formula: "BASIC * 0.25 (Metro Non-Metro Cap)", authority: "Section 10(13A)", isLocked: true },
  { id: "R03", code: "TRA", name: "Transport Commute Allowance", type: "Earning", sequence: 30, formula: "FLAT(3000)", authority: "Company Policy", isLocked: true },
  { id: "R04", code: "SPEC", name: "Special Monthly Allowance", type: "Earning", sequence: 40, formula: "BASIC * 0.15", authority: "Company Policy", isLocked: true },
  { id: "R05", code: "PF_EMP", name: "Employee Provident Fund", type: "Statutory", sequence: 50, formula: "MIN(BASIC * 0.12, 1800) [Voluntary opt-in uncapped]", authority: "EPFO India", isLocked: true },
  { id: "R06", code: "PF_EMPR", name: "Employer PF Contribution", type: "Statutory", sequence: 55, formula: "8.33% EPS + 3.67% EPF", authority: "EPFO India", isLocked: true },
  { id: "R07", code: "PROF_TAX", name: "State Professional Tax", type: "Statutory", sequence: 60, formula: "SLAB_LOOKUP(GROSS, 'KARNATAKA_SLAB')", authority: "State Commercial Tax", isLocked: true },
  { id: "R08", code: "TDS", name: "Income Tax Withholding", type: "Statutory", sequence: 70, formula: "COMPUTE_NEW_REGIME_TAX(ANNUAL_EST_GROSS) / 12", authority: "Income Tax Act 192", isLocked: true },
  { id: "R09", code: "GRATUITY", name: "Gratuity Liability Provision", type: "Statutory", sequence: 80, formula: "(15 * BASIC / 26) * YEARS_OF_SERVICE", authority: "Payment of Gratuity Act", isLocked: true },
  { id: "R10", code: "MED_INS", name: "Corporate Health Cover", type: "Deduction", sequence: 90, formula: "FLAT(750) [Family Floater Option]", authority: "Insurance Provider", isLocked: true },
];

export function SalaryRulesView() {
  const [rules] = useState<RuleItem[]>(ALL_RULES);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRule, setSelectedRule] = useState<RuleItem>(ALL_RULES[0]);

  const filteredRules = rules.filter(
    (r) =>
      r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.authority.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              COMPILATION AST // 18 RULES SECURED
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Salary Formulas &amp; Computation Sequence
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Deterministic salary rule definitions, statutory authority bindings, and order-of-execution execution tree.
          </p>
        </div>

        <div className="flex items-center gap-sm">
          <div className="px-md py-xs bg-tertiary-container/20 border border-tertiary/40 text-tertiary text-caption font-mono-tabular font-bold flex items-center gap-xs">
            <ShieldCheck className="w-4 h-4" />
            <span>CYCLE INTEGRITY VERIFIED</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-start">
        {/* Rules Table (8 cols) */}
        <div className="lg:col-span-8 bg-surface-container-low border border-outline-variant/40 shadow-sm overflow-hidden">
          <div className="p-md bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
            <span className="font-headline-sm font-bold text-on-surface">
              Execution Sequence Rules ({rules.length} Active Rules)
            </span>
            <div className="relative w-64">
              <Search className="w-4 h-4 absolute left-sm top-1/2 -translate-y-1/2 text-outline" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search rule formula..."
                className="h-row-h-dense w-full bg-surface pl-8 pr-sm text-body-md text-on-surface border border-outline-variant/40 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left font-body-md text-body-md border-collapse">
              <thead>
                <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption uppercase tracking-wider font-semibold">
                  <th className="px-md">Seq</th>
                  <th className="px-md">Rule Identifier</th>
                  <th className="px-md">Category</th>
                  <th className="px-md">Formula Expression</th>
                  <th className="px-md">Statutory Authority</th>
                  <th className="px-md text-center">Lock</th>
                </tr>
              </thead>
              <tbody className="divide-none bg-surface-container-low">
                {filteredRules.map((rule) => {
                  const isSelected = rule.id === selectedRule.id;
                  return (
                    <tr
                      key={rule.id}
                      onClick={() => setSelectedRule(rule)}
                      className={`h-row-h-default transition-colors cursor-pointer border-b border-outline-variant/10 ${
                        isSelected ? "bg-surface-container-high/70" : "hover:bg-surface-container"
                      }`}
                    >
                      <td className="px-md font-mono-tabular text-caption font-bold text-outline">
                        #{rule.sequence}
                      </td>
                      <td className="px-md py-xs">
                        <div className="font-bold text-on-surface">{rule.name}</div>
                        <div className="font-mono-tabular text-caption text-primary font-bold">
                          {rule.code}
                        </div>
                      </td>
                      <td className="px-md">
                        <span
                          className={`px-xs py-0.5 text-[10px] font-bold uppercase font-mono-tabular ${
                            rule.type === "Earning"
                              ? "bg-tertiary-container/30 text-tertiary"
                              : rule.type === "Statutory"
                              ? "bg-primary-container/30 text-primary"
                              : "bg-error-container/30 text-error"
                          }`}
                        >
                          {rule.type}
                        </span>
                      </td>
                      <td className="px-md font-mono-tabular text-caption text-on-surface-variant">
                        {rule.formula}
                      </td>
                      <td className="px-md text-caption text-outline">{rule.authority}</td>
                      <td className="px-md text-center">
                        <Lock className="w-3.5 h-3.5 text-outline inline-block" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Selected Rule Inspector (4 cols) */}
        <div className="lg:col-span-4 bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-md">
          <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
            <span className="text-caption font-mono-tabular text-primary uppercase font-bold">
              [RULE INSPECTOR // {selectedRule.code}]
            </span>
            <span className="text-caption text-tertiary font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> COMPILED
            </span>
          </div>

          <div className="space-y-xs">
            <h3 className="font-headline-sm font-bold text-on-surface">{selectedRule.name}</h3>
            <div className="font-mono-tabular text-caption text-secondary">
              Execution Sequence Index: {selectedRule.sequence}
            </div>
          </div>

          <div className="space-y-xs p-md bg-surface-container border border-outline-variant/30">
            <div className="text-caption font-caption text-outline uppercase font-semibold">
              AST AST Parser Representation
            </div>
            <pre className="p-xs bg-surface-container-lowest font-mono-tabular text-[12px] text-primary overflow-x-auto">
              {`DEFINE ${selectedRule.code} {\n  EXPR: ${selectedRule.formula}\n  AUTH: "${selectedRule.authority}"\n  LOCK: TRUE\n}`}
            </pre>
          </div>

          <div className="space-y-xs text-caption text-outline">
            <div className="flex justify-between py-1 border-b border-outline-variant/20">
              <span>Authority Framework</span>
              <span className="text-on-surface font-semibold">{selectedRule.authority}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-outline-variant/20">
              <span>Dependency Pre-requisites</span>
              <span className="text-on-surface font-mono-tabular">CONTRACT_BASE</span>
            </div>
            <div className="flex justify-between py-1 border-b border-outline-variant/20">
              <span>Taxability Treatment</span>
              <span className="text-tertiary font-semibold">Deterministic</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => alert(`Simulating test execution for ${selectedRule.code}: Passed in 2ms.`)}
            className="w-full h-row-h-dense bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-bold flex items-center justify-center gap-xs shadow-sm"
          >
            <Zap className="w-4 h-4" />
            <span>Dry Run Rule Verification</span>
          </button>
        </div>
      </div>
    </div>
  );
}
