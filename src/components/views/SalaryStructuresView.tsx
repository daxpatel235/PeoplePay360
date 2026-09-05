"use client";

import React, { useState } from "react";
import {
  History,
  Copy,
  Users,
  Save,
  Check,
  Plus,
  Minus,
  Download,
  GripVertical,
  Edit,
  MoreVertical,
  CheckCircle2,
  ShieldCheck,
  Info,
} from "lucide-react";
import { INITIAL_SALARY_STRUCTURE } from "@/data/mock-data";
import { formatINR } from "@/lib/utils";
import { NavItemKey } from "@/components/layout/Sidebar";

interface SalaryStructuresViewProps {
  onSelectTab: (tab: NavItemKey) => void;
}

export function SalaryStructuresView({ onSelectTab }: SalaryStructuresViewProps) {
  const [baseWageInput, setBaseWageInput] = useState<number>(40000);
  const [isSaved, setIsSaved] = useState(false);
  const [structure, setStructure] = useState(INITIAL_SALARY_STRUCTURE);

  // Dynamic Real-time Calculations
  const basic = Math.max(0, Number(baseWageInput) || 0);
  const hra = Math.round(basic * 0.25);
  const tra = 3000;
  const spec = Math.round(basic * 0.15);
  const gross = basic + hra + tra + spec;

  // Deductions
  let pf = Math.round(basic * 0.12);
  if (pf > 2000) pf = 2000; // EPFO Cap standard
  const pt = 200;

  // Dynamic TDS estimate based on gross slab
  let tds = 0;
  if (gross > 50000) {
    tds = Math.round((gross - 50000) * 0.2 + 2200);
  } else if (gross > 35000) {
    tds = Math.round((gross - 35000) * 0.1 + 500);
  } else {
    tds = 0;
  }

  const totalDeductions = pf + pt + tds;
  const netPay = gross - totalDeductions;
  const annualCtc = gross * 12;

  const netRatio = gross > 0 ? ((netPay / gross) * 100).toFixed(1) : "0";
  const dedRatio = gross > 0 ? ((totalDeductions / gross) * 100).toFixed(1) : "0";

  const handleSave = () => {
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
    }, 2000);
  };

  return (
    <div className="flex flex-col w-full animate-in fade-in duration-200">
      {/* Sub-Header & Telemetry Ribbon */}
      <div className="px-2xl py-lg bg-surface-container-low flex flex-col md:flex-row md:items-center justify-between gap-md border-b border-outline-variant/30 shadow-sm">
        <div className="space-y-xs min-w-0">
          <div className="flex items-center gap-xs">
            <span className="text-caption font-caption px-1.5 py-0.5 bg-primary-container/20 text-primary uppercase tracking-wider font-semibold font-mono-tabular">
              ENGINE CONFIG
            </span>
            <span className="text-caption font-caption px-1.5 py-0.5 bg-tertiary-container/20 text-tertiary uppercase tracking-wider font-semibold font-mono-tabular">
              STATUS: ACTIVE
            </span>
            <span className="text-caption font-caption text-outline font-mono-tabular">
              ID: {structure.id}
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight truncate font-bold">
            Salary Structure Builder: <span className="text-primary">{structure.name}</span>{" "}
            <span className="text-outline text-headline-md font-normal font-mono-tabular">
              ({structure.code})
            </span>
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-3xl">
            Configure automated earning rules, statutory deductions, formula dependencies, and real-time net salary computation preview.
          </p>
        </div>

        {/* Header Actions Strip */}
        <div className="flex items-center flex-wrap gap-xs shrink-0">
          <button
            type="button"
            onClick={() => alert("Current revision: v2.4 (Compiled & active for 48 engineers)")}
            className="h-row-h-dense px-sm bg-surface-container hover:bg-surface-container-high text-on-surface text-label-md font-label-md flex items-center gap-xs transition-colors"
          >
            <History className="w-4 h-4 text-secondary" />
            <span>Version History (v2.4)</span>
          </button>
          <button
            type="button"
            onClick={() => alert("Structure cloned into Developer Monthly (Copy).")}
            className="h-row-h-dense px-sm bg-surface-container hover:bg-surface-container-high text-on-surface text-label-md font-label-md flex items-center gap-xs transition-colors"
          >
            <Copy className="w-4 h-4 text-on-surface-variant" />
            <span>Duplicate Template</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectTab("employees")}
            className="h-row-h-dense px-sm bg-surface-container-high hover:bg-surface-bright text-secondary text-label-md font-label-md flex items-center gap-xs transition-colors"
          >
            <Users className="w-4 h-4" />
            <span>Assign to Employees (48 Active)</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className={`h-row-h-dense px-md text-label-md font-label-md flex items-center gap-xs transition-all shadow-sm font-bold ${
              isSaved
                ? "bg-tertiary text-surface font-bold"
                : "bg-primary-container hover:bg-primary-container/90 text-on-primary-container"
            }`}
          >
            {isSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{isSaved ? "Saved & Compiled!" : "Save Structure Changes"}</span>
          </button>
        </div>
      </div>

      {/* Main Split Architecture Viewport */}
      <div className="px-2xl py-xl grid grid-cols-1 lg:grid-cols-12 gap-xl">
        {/* LEFT COLUMN: 65% Formula & Rules Config */}
        <div className="lg:col-span-8 flex flex-col gap-lg min-w-0">
          {/* Section 1: Structure Metadata Block */}
          <div className="bg-surface-container-low p-lg shadow-sm border border-outline-variant/30">
            <div className="flex items-center justify-between pb-sm mb-md bg-surface-container-lowest/50 px-sm py-xs border-b border-outline-variant/20">
              <div className="flex items-center gap-xs">
                <span className="font-headline-sm text-headline-sm text-on-surface uppercase tracking-wider text-[12px] font-bold">
                  Structure Parameters &amp; Scheduling
                </span>
              </div>
              <span className="font-caption text-caption text-outline font-mono-tabular font-semibold">
                REVISION SEC-08 // AUTO-SYNC
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-md">
              <div className="space-y-xs">
                <label className="block font-caption text-caption text-outline uppercase tracking-wider font-semibold">
                  Structure Name
                </label>
                <input
                  type="text"
                  value={structure.name}
                  onChange={(e) => setStructure({ ...structure, name: e.target.value })}
                  className="w-full h-row-h-dense bg-surface px-sm text-body-md font-body-md text-on-surface focus:bg-surface-container transition-colors outline-none border border-outline-variant/40"
                />
              </div>

              <div className="space-y-xs">
                <label className="block font-caption text-caption text-outline uppercase tracking-wider font-semibold">
                  Internal Code
                </label>
                <input
                  type="text"
                  value={structure.code}
                  onChange={(e) => setStructure({ ...structure, code: e.target.value })}
                  className="w-full h-row-h-dense bg-surface px-sm text-mono-tabular font-mono-tabular text-primary font-bold focus:bg-surface-container transition-colors outline-none border border-outline-variant/40"
                />
              </div>

              <div className="space-y-xs">
                <label className="block font-caption text-caption text-outline uppercase tracking-wider font-semibold">
                  Working Schedule
                </label>
                <select
                  value={structure.schedule}
                  onChange={(e) => setStructure({ ...structure, schedule: e.target.value })}
                  className="w-full h-row-h-dense bg-surface px-sm text-body-md font-body-md text-on-surface focus:bg-surface-container transition-colors outline-none border border-outline-variant/40"
                >
                  <option>Standard 40h/week (Mon-Fri)</option>
                  <option>Flexible 45h/week</option>
                  <option>On-Call Rotating 36h</option>
                </select>
              </div>

              <div className="space-y-xs">
                <label className="block font-caption text-caption text-outline uppercase tracking-wider font-semibold">
                  Currency Base
                </label>
                <div className="flex items-center bg-surface px-sm h-row-h-dense border border-outline-variant/40">
                  <span className="font-mono-tabular text-secondary font-bold mr-xs">
                    ₹ INR
                  </span>
                  <span className="font-caption text-caption text-outline font-mono-tabular">
                    (Indian Rupee)
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Earnings & Allowances Group */}
          <div className="bg-surface-container-low shadow-sm overflow-hidden border border-outline-variant/30">
            <div className="px-lg py-sm bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
              <div className="flex items-center gap-sm">
                <Plus className="w-4 h-4 text-tertiary" />
                <span className="font-headline-sm text-headline-sm text-on-surface tracking-tight font-bold">
                  Earnings &amp; Allowances
                </span>
                <span className="px-1.5 py-0.5 text-caption font-caption bg-tertiary-container/30 text-tertiary font-bold uppercase font-mono-tabular">
                  4 Rules Active
                </span>
              </div>
              <div className="flex items-center gap-xs font-mono-tabular text-caption text-on-surface-variant">
                <span>Group Subtotal:</span>
                <span className="text-tertiary font-bold text-body-md font-mono-tabular">
                  {formatINR(gross)}
                </span>
              </div>
            </div>

            {/* Table: Earnings Rules */}
            <div className="overflow-x-auto">
              <table className="w-full text-left font-body-md text-body-md">
                <thead>
                  <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption text-caption uppercase tracking-wider">
                    <th className="w-8 px-sm text-center">#</th>
                    <th className="px-md">Allowance Rule Name</th>
                    <th className="px-md">Rule Code</th>
                    <th className="px-md">Calculation Paradigm</th>
                    <th className="px-md">Tax Classification</th>
                    <th className="px-md text-right">Computed Amount</th>
                    <th className="w-16 px-sm text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-none bg-surface-container-low">
                  {/* Basic */}
                  <tr className="h-row-h-default bg-surface-container-low hover:bg-surface-container transition-colors group">
                    <td className="px-sm text-center text-outline">
                      <GripVertical className="w-4 h-4 text-outline" />
                    </td>
                    <td className="px-md font-body-md-strong text-on-surface">
                      <div className="flex items-center gap-xs">
                        <span>Basic Salary</span>
                        <span className="px-1 py-0.2 bg-surface-container-high text-[10px] text-secondary font-mono-tabular uppercase">
                          Anchor
                        </span>
                      </div>
                    </td>
                    <td className="px-md font-mono-tabular text-primary font-bold">BASIC</td>
                    <td className="px-md">
                      <div className="flex items-center gap-xs">
                        <span className="px-1.5 py-0.5 text-caption font-caption bg-surface-container-high text-on-surface">
                          Fixed Base
                        </span>
                        <span className="font-mono-tabular text-outline text-[12px]">Direct Variable</span>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-1.5 py-0.5 text-caption font-caption bg-primary-container/20 text-primary uppercase font-semibold">
                        Fully Taxable
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-on-surface font-semibold tabular-nums">
                      {formatINR(basic)}
                    </td>
                    <td className="px-sm text-center">
                      <div className="flex items-center justify-center gap-xs opacity-60 group-hover:opacity-100 transition-opacity">
                        <button type="button" className="w-6 h-6 hover:bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* HRA */}
                  <tr className="h-row-h-default bg-surface-container-low/70 hover:bg-surface-container transition-colors group">
                    <td className="px-sm text-center text-outline">
                      <GripVertical className="w-4 h-4 text-outline" />
                    </td>
                    <td className="px-md font-body-md-strong text-on-surface">
                      House Rent Allowance (HRA)
                    </td>
                    <td className="px-md font-mono-tabular text-primary font-bold">HRA</td>
                    <td className="px-md">
                      <div className="flex items-center gap-xs">
                        <span className="px-1.5 py-0.5 text-caption font-caption bg-surface-container-high text-on-surface">
                          Percentage
                        </span>
                        <span className="font-mono-tabular text-tertiary text-[12px]">
                          25.0% of BASIC
                        </span>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-1.5 py-0.5 text-caption font-caption bg-tertiary-container/30 text-tertiary uppercase font-semibold">
                        Partial Exemption
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-on-surface font-semibold tabular-nums">
                      {formatINR(hra)}
                    </td>
                    <td className="px-sm text-center">
                      <div className="flex items-center justify-center gap-xs opacity-60 group-hover:opacity-100 transition-opacity">
                        <button type="button" className="w-6 h-6 hover:bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* TRA */}
                  <tr className="h-row-h-default bg-surface-container-low hover:bg-surface-container transition-colors group">
                    <td className="px-sm text-center text-outline">
                      <GripVertical className="w-4 h-4 text-outline" />
                    </td>
                    <td className="px-md font-body-md-strong text-on-surface">
                      Transport Allowance
                    </td>
                    <td className="px-md font-mono-tabular text-primary font-bold">TRA</td>
                    <td className="px-md">
                      <div className="flex items-center gap-xs">
                        <span className="px-1.5 py-0.5 text-caption font-caption bg-surface-container-high text-on-surface">
                          Fixed Amount
                        </span>
                        <span className="font-mono-tabular text-outline text-[12px]">Flat Nominal</span>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-1.5 py-0.5 text-caption font-caption bg-primary-container/20 text-primary uppercase font-semibold">
                        Fully Taxable
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-on-surface font-semibold tabular-nums">
                      {formatINR(tra)}
                    </td>
                    <td className="px-sm text-center">
                      <div className="flex items-center justify-center gap-xs opacity-60 group-hover:opacity-100 transition-opacity">
                        <button type="button" className="w-6 h-6 hover:bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* Special */}
                  <tr className="h-row-h-default bg-surface-container-low/70 hover:bg-surface-container transition-colors group">
                    <td className="px-sm text-center text-outline">
                      <GripVertical className="w-4 h-4 text-outline" />
                    </td>
                    <td className="px-md font-body-md-strong text-on-surface">
                      Special Allowance
                    </td>
                    <td className="px-md font-mono-tabular text-primary font-bold">SPEC</td>
                    <td className="px-md">
                      <div className="flex items-center gap-xs font-mono-tabular text-[12px]">
                        <span className="px-1.5 py-0.5 text-caption font-caption bg-primary-container/30 text-primary">
                          Formula
                        </span>
                        <span className="text-secondary">(BASIC * 0.15)</span>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-1.5 py-0.5 text-caption font-caption bg-primary-container/20 text-primary uppercase font-semibold">
                        Fully Taxable
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-on-surface font-semibold tabular-nums">
                      {formatINR(spec)}
                    </td>
                    <td className="px-sm text-center">
                      <div className="flex items-center justify-center gap-xs opacity-60 group-hover:opacity-100 transition-opacity">
                        <button type="button" className="w-6 h-6 hover:bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: Statutory & Voluntary Deductions Group */}
          <div className="bg-surface-container-low shadow-sm overflow-hidden border border-outline-variant/30">
            <div className="px-lg py-sm bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
              <div className="flex items-center gap-sm">
                <Minus className="w-4 h-4 text-error" />
                <span className="font-headline-sm text-headline-sm text-on-surface tracking-tight font-bold">
                  Statutory &amp; Voluntary Deductions
                </span>
                <span className="px-1.5 py-0.5 text-caption font-caption bg-error-container/40 text-error font-bold uppercase font-mono-tabular">
                  3 Deductions Active
                </span>
              </div>
              <div className="flex items-center gap-xs font-mono-tabular text-caption text-on-surface-variant">
                <span>Deductions Subtotal:</span>
                <span className="text-error font-bold text-body-md font-mono-tabular">
                  -{formatINR(totalDeductions)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-body-md text-body-md">
                <thead>
                  <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption text-caption uppercase tracking-wider">
                    <th className="w-8 px-sm text-center">#</th>
                    <th className="px-md">Deduction Rule Name</th>
                    <th className="px-md">Rule Code</th>
                    <th className="px-md">Calculation Logic</th>
                    <th className="px-md">Statute Authority</th>
                    <th className="px-md text-right">Deduction Value</th>
                    <th className="w-16 px-sm text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-none bg-surface-container-low">
                  {/* PF */}
                  <tr className="h-row-h-default bg-surface-container-low hover:bg-surface-container transition-colors group">
                    <td className="px-sm text-center text-outline">
                      <GripVertical className="w-4 h-4 text-outline" />
                    </td>
                    <td className="px-md font-body-md-strong text-on-surface">
                      Provident Fund (PF)
                    </td>
                    <td className="px-md font-mono-tabular text-primary font-bold">PF_EMP</td>
                    <td className="px-md">
                      <div className="flex items-center gap-xs font-mono-tabular text-[12px]">
                        <span className="px-1.5 py-0.5 text-caption font-caption bg-surface-container-high text-on-surface">
                          Statutory %
                        </span>
                        <span className="text-secondary">12% BASIC (Capped ₹15k opt)</span>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-1.5 py-0.5 text-caption font-caption bg-surface-container text-on-surface-variant uppercase font-mono-tabular">
                        EPFO India
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-error font-semibold tabular-nums">
                      -{formatINR(pf)}
                    </td>
                    <td className="px-sm text-center">
                      <div className="flex items-center justify-center gap-xs opacity-60 group-hover:opacity-100 transition-opacity">
                        <button type="button" className="w-6 h-6 hover:bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* PT */}
                  <tr className="h-row-h-default bg-surface-container-low/70 hover:bg-surface-container transition-colors group">
                    <td className="px-sm text-center text-outline">
                      <GripVertical className="w-4 h-4 text-outline" />
                    </td>
                    <td className="px-md font-body-md-strong text-on-surface">
                      Professional Tax
                    </td>
                    <td className="px-md font-mono-tabular text-primary font-bold">PROF_TAX</td>
                    <td className="px-md">
                      <div className="flex items-center gap-xs">
                        <span className="px-1.5 py-0.5 text-caption font-caption bg-surface-container-high text-on-surface">
                          Slab Table
                        </span>
                        <span className="font-mono-tabular text-outline text-[12px]">Karnataka State Slab</span>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-1.5 py-0.5 text-caption font-caption bg-surface-container text-on-surface-variant uppercase font-mono-tabular">
                        State Rev
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-error font-semibold tabular-nums">
                      -{formatINR(pt)}
                    </td>
                    <td className="px-sm text-center">
                      <div className="flex items-center justify-center gap-xs opacity-60 group-hover:opacity-100 transition-opacity">
                        <button type="button" className="w-6 h-6 hover:bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>

                  {/* TDS */}
                  <tr className="h-row-h-default bg-surface-container-low hover:bg-surface-container transition-colors group">
                    <td className="px-sm text-center text-outline">
                      <GripVertical className="w-4 h-4 text-outline" />
                    </td>
                    <td className="px-md font-body-md-strong text-on-surface">
                      Income Tax (TDS)
                    </td>
                    <td className="px-md font-mono-tabular text-primary font-bold">TDS</td>
                    <td className="px-md">
                      <div className="flex items-center gap-xs font-mono-tabular text-[12px]">
                        <span className="px-1.5 py-0.5 text-caption font-caption bg-primary-container/30 text-primary">
                          Dynamic Engine
                        </span>
                        <span className="text-secondary">EST_ANNUAL_TAX / 12</span>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-1.5 py-0.5 text-caption font-caption bg-surface-container text-on-surface-variant uppercase font-mono-tabular">
                        ITD 192B
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-error font-semibold tabular-nums">
                      -{formatINR(tds)}
                    </td>
                    <td className="px-sm text-center">
                      <div className="flex items-center justify-center gap-xs opacity-60 group-hover:opacity-100 transition-opacity">
                        <button type="button" className="w-6 h-6 hover:bg-surface-container-high flex items-center justify-center text-outline hover:text-on-surface">
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Action Bar Bottom Strip */}
          <div className="flex flex-wrap items-center justify-between gap-sm p-md bg-surface-container-low shadow-sm border border-outline-variant/30">
            <div className="flex items-center gap-xs">
              <button
                type="button"
                onClick={() => alert("Add custom earning allowance rule modal opened.")}
                className="h-row-h-dense px-sm bg-surface-container-high hover:bg-surface-bright text-on-surface text-label-md font-label-md flex items-center gap-xs transition-colors font-semibold"
              >
                <Plus className="w-4 h-4 text-tertiary" />
                <span>Add Earning Rule</span>
              </button>
              <button
                type="button"
                onClick={() => alert("Add statutory deduction rule modal opened.")}
                className="h-row-h-dense px-sm bg-surface-container-high hover:bg-surface-bright text-on-surface text-label-md font-label-md flex items-center gap-xs transition-colors font-semibold"
              >
                <Minus className="w-4 h-4 text-error" />
                <span>Add Deduction Rule</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => alert("Standard Indian Payroll Template v2.4 successfully re-imported.")}
              className="h-row-h-dense px-sm bg-surface-container hover:bg-surface-container-high text-secondary text-label-md font-label-md flex items-center gap-xs transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Import from Standard Indian Payroll Template</span>
            </button>
          </div>

          {/* Telemetry Code Syntax preview */}
          <div className="bg-surface-container-lowest p-md border-l-2 border-primary shadow-sm space-y-xs">
            <div className="flex items-center justify-between text-caption font-caption text-outline uppercase tracking-wider font-semibold">
              <span>AST Compiled Rule Dependency Graph</span>
              <span className="text-tertiary font-mono-tabular">0 CYCLIC LOOPS DETECTED</span>
            </div>
            <p className="font-mono-tabular text-[12px] text-on-surface-variant leading-relaxed">
              GROSS = BASIC + (BASIC * 0.25) + 3000 + (BASIC * 0.15); DEDUCTIONS = clamp(BASIC * 0.12, 1800, 2000) + 200 + TDS_CALC(GROSS); NET = GROSS - DEDUCTIONS;
            </p>
          </div>
        </div>

        {/* RIGHT COLUMN: 35% Live Real-Time Payroll Computation Preview Engine */}
        <div className="lg:col-span-4 flex flex-col gap-lg">
          <div className="sticky top-20 bg-surface-container-low shadow-xl flex flex-col border border-outline-variant/40">
            {/* Header Ribbon */}
            <div className="p-md bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
              <div className="flex items-center gap-xs">
                <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse" />
                <span className="font-headline-sm text-headline-sm text-on-surface text-[13px] uppercase tracking-wider font-bold">
                  Computation Engine
                </span>
              </div>
              <span className="px-1.5 py-0.5 bg-primary-container text-on-primary-container font-mono-tabular text-caption font-caption font-bold">
                LIVE TELEMETRY
              </span>
            </div>

            {/* Dynamic Wage Testing Field */}
            <div className="p-md bg-surface-container-high flex flex-col gap-xs border-b border-outline-variant/30">
              <label className="block font-caption text-caption text-secondary uppercase tracking-wider font-semibold">
                Test Input: Base Wage Simulation
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-sm text-on-surface-variant font-mono-tabular font-bold">
                  ₹
                </span>
                <input
                  type="number"
                  step="1000"
                  value={baseWageInput}
                  onChange={(e) => setBaseWageInput(Number(e.target.value))}
                  className="w-full h-row-h-dense bg-surface pl-8 pr-sm text-mono-metric font-mono-metric text-on-surface focus:outline-none focus:bg-surface-container-lowest transition-colors tabular-nums font-bold border border-outline-variant/40"
                />
              </div>
              <div className="flex justify-between items-center text-caption font-caption text-outline font-mono-tabular pt-1">
                <span>Min: ₹10,000</span>
                <span>
                  Presets:{" "}
                  <button
                    type="button"
                    onClick={() => setBaseWageInput(35000)}
                    className="text-primary hover:underline font-bold"
                  >
                    ₹35k
                  </button>{" "}
                  |{" "}
                  <button
                    type="button"
                    onClick={() => setBaseWageInput(40000)}
                    className="text-primary hover:underline font-bold"
                  >
                    ₹40k
                  </button>{" "}
                  |{" "}
                  <button
                    type="button"
                    onClick={() => setBaseWageInput(65000)}
                    className="text-primary hover:underline font-bold"
                  >
                    ₹65k
                  </button>
                </span>
                <span>Max: ₹2,50,000</span>
              </div>
            </div>

            {/* Telemetry Breakdown Ledger */}
            <div className="p-md flex flex-col gap-sm bg-surface-container-low">
              <div className="font-caption text-caption text-outline uppercase tracking-wider flex justify-between font-semibold">
                <span>Component Breakdown</span>
                <span>Rate / Amount</span>
              </div>

              {/* Earnings Breakdown Stack */}
              <div className="space-y-xs font-mono-tabular text-[13px]">
                <div className="flex justify-between items-center py-0.5 text-on-surface-variant">
                  <span>Base Wage:</span>
                  <span className="font-semibold text-on-surface">{formatINR(basic)}</span>
                </div>
                <div className="flex justify-between items-center py-0.5 text-on-surface-variant">
                  <span className="flex items-center gap-xs">
                    <span>HRA</span>
                    <span className="text-[10px] text-tertiary">(25%)</span>
                  </span>
                  <span className="text-tertiary">+{formatINR(hra)}</span>
                </div>
                <div className="flex justify-between items-center py-0.5 text-on-surface-variant">
                  <span className="flex items-center gap-xs">
                    <span>Transport</span>
                    <span className="text-[10px] text-outline">(Flat)</span>
                  </span>
                  <span className="text-tertiary">+{formatINR(tra)}</span>
                </div>
                <div className="flex justify-between items-center py-0.5 text-on-surface-variant">
                  <span className="flex items-center gap-xs">
                    <span>Special</span>
                    <span className="text-[10px] text-primary">(15%)</span>
                  </span>
                  <span className="text-tertiary">+{formatINR(spec)}</span>
                </div>
              </div>

              {/* Gross Pill Bar */}
              <div className="p-sm bg-surface-container flex items-center justify-between my-xs border border-outline-variant/30">
                <span className="font-label-md text-label-md text-on-surface font-bold uppercase tracking-wider">
                  Gross Earnings
                </span>
                <span className="font-mono-tabular font-bold text-tertiary text-body-lg">
                  {formatINR(gross)}
                </span>
              </div>

              {/* Deductions Breakdown Stack */}
              <div className="space-y-xs font-mono-tabular text-[13px]">
                <div className="flex justify-between items-center py-0.5 text-on-surface-variant">
                  <span className="flex items-center gap-xs">
                    <span>Provident Fund</span>
                    <span className="text-[10px] text-error">(12% / Cap)</span>
                  </span>
                  <span className="text-error">-{formatINR(pf)}</span>
                </div>
                <div className="flex justify-between items-center py-0.5 text-on-surface-variant">
                  <span className="flex items-center gap-xs">
                    <span>Professional Tax</span>
                    <span className="text-[10px] text-outline">(Fixed slab)</span>
                  </span>
                  <span className="text-error">-{formatINR(pt)}</span>
                </div>
                <div className="flex justify-between items-center py-0.5 text-on-surface-variant">
                  <span className="flex items-center gap-xs">
                    <span>Income Tax (TDS)</span>
                    <span className="text-[10px] text-error">(Est Monthly)</span>
                  </span>
                  <span className="text-error">-{formatINR(tds)}</span>
                </div>
              </div>

              {/* Total Deductions Row */}
              <div className="flex items-center justify-between py-xs px-sm bg-error-container/10 border border-error-container/30">
                <span className="font-caption text-caption text-error font-semibold uppercase">
                  Total Statutory Deductions
                </span>
                <span className="font-mono-tabular font-bold text-error text-[13px]">
                  -{formatINR(totalDeductions)}
                </span>
              </div>

              {/* Sparkline Distribution Mini-Vis */}
              <div className="pt-sm pb-xs space-y-xs">
                <div className="flex justify-between text-caption font-caption text-outline">
                  <span>Earnings / Deductions Ratio</span>
                  <span className="text-primary font-mono-tabular font-semibold">
                    {netRatio}% Net Yield
                  </span>
                </div>
                <div className="w-full h-1.5 bg-surface-container-highest flex overflow-hidden">
                  <div className="h-full bg-primary-container" style={{ width: `${netRatio}%` }} />
                  <div className="h-full bg-error" style={{ width: `${dedRatio}%` }} />
                </div>
              </div>

              {/* Large Pay Summary Callout Box */}
              <div className="p-md bg-surface-container-lowest mt-xs space-y-xs border border-outline-variant/30">
                <div className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                  Net Payable Take-Home Salary
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="font-display text-display text-primary font-mono-metric tabular-nums font-bold">
                    {formatINR(netPay)}
                  </span>
                  <span className="font-caption text-caption text-on-surface-variant font-mono-tabular">
                    / month
                  </span>
                </div>
                <div className="pt-xs flex items-center justify-between text-caption font-caption">
                  <span className="text-outline uppercase">Annual Estimated CTC:</span>
                  <span className="font-mono-tabular font-bold text-on-surface text-[14px]">
                    {formatINR(annualCtc)}
                  </span>
                </div>
              </div>

              {/* Statutory Compliance Status Strip */}
              <div className="p-sm bg-surface-container space-y-xs mt-xs border border-outline-variant/20">
                <div className="font-caption text-caption text-outline uppercase tracking-wider font-bold">
                  Compliance Verification Flags
                </div>
                <div className="flex flex-col gap-xs">
                  <div className="flex items-center gap-xs text-[11px] font-caption text-tertiary">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>EPFO Compliant (Form 3A / 6A Automated)</span>
                  </div>
                  <div className="flex items-center gap-xs text-[11px] font-caption text-tertiary">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Income Tax New Regime Verified (FY 2026-27)</span>
                  </div>
                  <div className="flex items-center gap-xs text-[11px] font-caption text-secondary">
                    <Info className="w-3.5 h-3.5" />
                    <span>Gratuity Provisioning Eligible (15 days/yr)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Status Bar */}
            <div className="px-md py-xs bg-surface-container-lowest flex items-center justify-between text-[11px] font-mono-tabular text-outline border-t border-outline-variant/30">
              <span>LATENCY: 4ms</span>
              <span className="text-tertiary font-bold">AST READY</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
