"use client";

import React, { useState } from "react";
import {
  Calendar,
  Download,
  RotateCw,
  Zap,
  Route,
  CheckCircle2,
  Users,
  UserCheck,
  PlaneTakeoff,
  AlertCircle,
  IndianRupee,
  Clock,
  ArrowRight,
  TrendingUp,
  UserPlus,
  FilePlus,
  CalendarPlus,
  PlusCircle,
  GitBranch,
  PlayCircle,
  AlertTriangle,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  PIPELINE_STAGES,
  FINANCIAL_TRENDS,
  INITIAL_AUTHORIZATIONS,
  INITIAL_AUDIT_LOGS,
} from "@/data/mock-data";
import { NavItemKey } from "@/components/layout/Sidebar";
import { formatINR } from "@/lib/utils";

interface DashboardViewProps {
  onSelectTab: (tab: NavItemKey) => void;
  onOpenAddEmployee: () => void;
}

export function DashboardView({
  onSelectTab,
  onOpenAddEmployee,
}: DashboardViewProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [authorizations, setAuthorizations] = useState(INITIAL_AUTHORIZATIONS);
  const [auditLogs] = useState(INITIAL_AUDIT_LOGS);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setIsRefreshing(false);
    }, 600);
  };

  const handleApproveAuth = (id: string) => {
    setAuthorizations((prev) => prev.filter((a) => a.id !== id));
  };

  const handleRejectAuth = (id: string) => {
    setAuthorizations((prev) => prev.filter((a) => a.id !== id));
  };

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* TOP CONSOLE CONTROLLER */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="font-caption text-caption text-primary tracking-widest uppercase font-semibold">
              HR Intelligence Telemetry • Region AP-SOUTH-1
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            HR Dashboard
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Overview of your organization&apos;s workforce and payroll intelligence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-sm">
          {/* Date Range Selector */}
          <div className="flex items-center bg-surface-container border border-outline-variant/50 px-sm h-row-h-dense gap-xs hover:border-outline transition-colors select-none">
            <Calendar className="w-4 h-4 text-outline" />
            <span className="font-mono-tabular text-mono-tabular text-on-surface font-semibold">
              Sep 01, 2026 – Sep 30, 2026
            </span>
          </div>

          {/* Export / Refresh Buttons */}
          <button
            type="button"
            onClick={() => {
              const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(FINANCIAL_TRENDS, null, 2));
              const downloadAnchor = document.createElement("a");
              downloadAnchor.setAttribute("href", dataStr);
              downloadAnchor.setAttribute("download", "peoplepay360_telemetry.json");
              document.body.appendChild(downloadAnchor);
              downloadAnchor.click();
              downloadAnchor.remove();
            }}
            className="flex items-center justify-center px-sm h-row-h-dense bg-surface-container border border-outline-variant/50 text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors"
          >
            <Download className="w-4 h-4 mr-1" />
            <span className="font-label-md text-label-md uppercase">Export</span>
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            className={`flex items-center justify-center w-8 h-8 bg-surface-container border border-outline-variant/50 text-on-surface-variant hover:text-on-surface hover:border-primary transition-transform ${
              isRefreshing ? "rotate-180 duration-500" : ""
            }`}
            title="Re-sync data feeds"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-outline-variant/40 mx-xs hidden sm:block" />

          {/* Primary Action: Run Payroll */}
          <button
            type="button"
            onClick={() => onSelectTab("payruns")}
            className="flex items-center gap-xs px-lg h-row-h-dense bg-primary-container text-on-primary-container font-label-md text-label-md uppercase tracking-wide hover:bg-primary-container/90 active:scale-[0.99] transition-all shadow-md font-bold"
          >
            <Zap className="w-4 h-4 fill-current" />
            <span>Run Payroll</span>
          </button>
        </div>
      </header>

      {/* BUSINESS PROCESS PIPELINE (INTERACTIVE STEPPER) */}
      <section
        aria-label="End to End Pipeline"
        className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col gap-xs shadow-sm"
      >
        <div className="flex items-center justify-between pb-xs border-b border-outline-variant/20">
          <span className="font-caption text-caption uppercase text-outline tracking-wider flex items-center gap-xs">
            <Route className="w-3.5 h-3.5 text-tertiary" />
            End-to-End Enterprise Flow Pipeline • Current Pay Period Execution Cycle
          </span>
          <span className="font-caption text-caption text-primary font-bold">
            Stage 8 of 10 Active
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 xl:grid-cols-10 gap-xs pt-xs">
          {PIPELINE_STAGES.map((stage) => {
            const isCurrent = stage.step === "08";
            return (
              <button
                key={stage.step}
                type="button"
                onClick={() => onSelectTab(stage.path as NavItemKey)}
                className={`group flex flex-col justify-between p-xs text-left transition-all ${
                  isCurrent
                    ? "bg-primary-container/20 border-l-2 border-primary"
                    : "bg-surface-container hover:bg-surface-container-high border-l border-tertiary"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`font-caption text-caption ${
                      isCurrent
                        ? "text-primary font-bold"
                        : "text-outline group-hover:text-on-surface"
                    }`}
                  >
                    {stage.step}. {stage.name}
                  </span>
                  {isCurrent ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-tertiary" />
                  )}
                </div>
                <div className="flex items-baseline justify-between mt-xs">
                  <span
                    className={`font-mono-tabular text-mono-tabular font-bold ${
                      isCurrent ? "text-primary" : "text-on-surface"
                    }`}
                  >
                    {stage.count}
                  </span>
                  <span
                    className={`font-caption text-caption font-bold ${
                      isCurrent
                        ? "bg-primary-container px-1 text-on-primary-container"
                        : stage.tag.includes("Req")
                        ? "text-secondary"
                        : "text-tertiary"
                    }`}
                  >
                    {stage.tag}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6 HIGH-DENSITY KPI TILES */}
      <section
        aria-label="KPI Metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-md"
      >
        {/* Tile 1: Total Employees */}
        <div
          onClick={() => onSelectTab("employees")}
          className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col justify-between relative overflow-hidden group hover:border-primary/50 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-caption text-caption uppercase tracking-wider text-outline font-semibold">
              Total Employees
            </span>
            <Users className="w-4 h-4 text-primary" />
          </div>
          <div className="my-sm">
            <div className="font-mono-metric text-mono-metric text-on-surface font-bold">
              128
            </div>
            <div className="flex items-center gap-xs mt-xs">
              <span className="px-1 bg-tertiary-container/30 text-tertiary border border-tertiary/40 font-caption text-caption font-bold">
                +8 this mo
              </span>
              <span className="font-caption text-caption text-outline">94% active</span>
            </div>
          </div>
          <svg className="w-full h-4 stroke-primary" fill="none" preserveAspectRatio="none" viewBox="0 0 100 20">
            <polyline points="0,15 15,14 30,16 45,10 60,11 75,7 90,4 100,2" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>

        {/* Tile 2: Present Today */}
        <div
          onClick={() => onSelectTab("attendance")}
          className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col justify-between relative group hover:border-primary/50 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-caption text-caption uppercase tracking-wider text-outline font-semibold">
              Present Today
            </span>
            <UserCheck className="w-4 h-4 text-tertiary" />
          </div>
          <div className="my-sm">
            <div className="font-mono-metric text-mono-metric text-on-surface font-bold">
              116
            </div>
            <div className="flex items-center gap-xs mt-xs">
              <span className="px-1 bg-tertiary-container/30 text-tertiary border border-tertiary/40 font-caption text-caption font-bold">
                90.6% rate
              </span>
              <span className="font-caption text-caption text-outline">104 on-time</span>
            </div>
          </div>
          <div className="w-full bg-surface-container-highest h-1 overflow-hidden">
            <div className="bg-tertiary h-full" style={{ width: "90.6%" }} />
          </div>
        </div>

        {/* Tile 3: On Leave */}
        <div
          onClick={() => onSelectTab("time-off")}
          className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col justify-between group hover:border-primary/50 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-caption text-caption uppercase tracking-wider text-outline font-semibold">
              On Leave
            </span>
            <PlaneTakeoff className="w-4 h-4 text-secondary" />
          </div>
          <div className="my-sm">
            <div className="font-mono-metric text-mono-metric text-on-surface font-bold">
              7
            </div>
            <div className="flex items-center gap-xs mt-xs">
              <span className="px-1 bg-surface-container-highest text-secondary font-caption text-caption">
                5 Apprv • 2 Cas
              </span>
              <span className="font-caption text-caption text-outline">5 pending</span>
            </div>
          </div>
          <div className="flex gap-1 items-center">
            <span className="h-1 flex-1 bg-secondary" />
            <span className="h-1 flex-1 bg-secondary" />
            <span className="h-1 flex-1 bg-secondary/30" />
            <span className="h-1 flex-1 bg-secondary/30" />
          </div>
        </div>

        {/* Tile 4: Pending Action */}
        <div className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col justify-between group hover:border-primary/50 transition-colors shadow-sm">
          <div className="flex items-center justify-between">
            <span className="font-caption text-caption uppercase tracking-wider text-outline font-semibold">
              Pending Action
            </span>
            <AlertCircle className="w-4 h-4 text-error" />
          </div>
          <div className="my-sm">
            <div className="font-mono-metric text-mono-metric text-on-surface font-bold">
              5
            </div>
            <div className="flex items-center gap-xs mt-xs">
              <span className="px-1 bg-error-container/30 text-error border border-error/40 font-caption text-caption font-bold">
                3 Leave
              </span>
              <span className="font-caption text-caption text-outline">2 Check-in Sync</span>
            </div>
          </div>
          <div className="flex items-center justify-between text-caption font-caption text-outline border-t border-outline-variant/20 pt-1">
            <span>SLA Remaining</span>
            <span className="font-mono-tabular text-on-surface font-bold">3h 40m</span>
          </div>
        </div>

        {/* Tile 5: Monthly Payroll Net */}
        <div
          onClick={() => onSelectTab("payruns")}
          className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col justify-between group hover:border-primary/50 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-caption text-caption uppercase tracking-wider text-outline font-semibold">
              Monthly Payroll Net
            </span>
            <IndianRupee className="w-4 h-4 text-primary" />
          </div>
          <div className="my-sm">
            <div className="font-mono-metric text-mono-metric text-primary font-bold">
              ₹72,50,000
            </div>
            <div className="flex items-center gap-xs mt-xs">
              <span className="px-1 bg-tertiary-container/30 text-tertiary border border-tertiary/40 font-caption text-caption font-bold">
                +4.2%
              </span>
              <span className="font-caption text-caption text-outline">₹82.4L Gross</span>
            </div>
          </div>
          <div className="text-caption font-caption text-outline border-t border-outline-variant/20 pt-1 flex justify-between">
            <span>Total Deductions</span>
            <span className="font-mono-tabular text-on-surface">₹9.9L</span>
          </div>
        </div>

        {/* Tile 6: Open Payruns */}
        <div
          onClick={() => onSelectTab("payruns")}
          className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col justify-between group hover:border-primary/50 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="font-caption text-caption uppercase tracking-wider text-outline font-semibold">
              Open Payruns
            </span>
            <Clock className="w-4 h-4 text-secondary" />
          </div>
          <div className="my-sm">
            <div className="font-mono-metric text-mono-metric text-on-surface font-bold">
              2 Runs
            </div>
            <div className="flex items-center gap-xs mt-xs">
              <span className="px-1 bg-secondary-container/30 text-secondary border border-secondary-container/50 font-caption text-caption font-bold">
                Sep &apos;26 In Review
              </span>
            </div>
          </div>
          <div className="text-caption font-caption text-outline border-t border-outline-variant/20 pt-1 flex justify-between">
            <span>Q3 Bonus Batch</span>
            <span className="text-secondary font-mono-tabular">Draft</span>
          </div>
        </div>
      </section>

      {/* MAIN DUAL COLUMN COCKPIT (70 / 30) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2xl items-start">
        {/* LEFT COLUMN (8 cols) */}
        <div className="lg:col-span-8 flex flex-col gap-2xl">
          {/* 1. PAYROLL FINANCIAL TELEMETRY CHART */}
          <section className="bg-surface-container-low border border-outline-variant/40 p-lg flex flex-col gap-md shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-sm border-b border-outline-variant/30 pb-md">
              <div className="space-y-xs">
                <div className="flex items-center gap-xs">
                  <span className="px-1.5 py-0.5 bg-primary-container text-on-primary text-caption font-caption font-bold uppercase tracking-wider">
                    Telemetry Unit 01
                  </span>
                  <span className="font-caption text-caption text-outline">
                    Fiscal Year 2026-27
                  </span>
                </div>
                <h2 className="font-headline-md text-headline-md font-bold text-on-surface">
                  Payroll Allocation &amp; Trend Engine
                </h2>
              </div>
              {/* Chart Legends */}
              <div className="flex items-center gap-md text-caption font-caption flex-wrap">
                <div className="flex items-center gap-xs">
                  <span className="w-3 h-3 bg-primary" />
                  <span className="text-on-surface">Net Disbursed (₹72.5L)</span>
                </div>
                <div className="flex items-center gap-xs">
                  <span className="w-3 h-3 bg-outline" />
                  <span className="text-on-surface-variant">Gross Salary (₹82.4L)</span>
                </div>
                <div className="flex items-center gap-xs">
                  <span className="w-3 h-3 bg-error" />
                  <span className="text-on-surface-variant">TDS &amp; Deductions (₹9.9L)</span>
                </div>
              </div>
            </div>

            {/* Recharts Bar Chart */}
            <div className="w-full h-72 bg-surface-container border border-outline-variant/20 p-sm relative">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={FINANCIAL_TRENDS} margin={{ top: 15, right: 10, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2d3449" vertical={false} />
                  <XAxis
                    dataKey="month"
                    stroke="#958da1"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: "#4a4455" }}
                  />
                  <YAxis
                    stroke="#958da1"
                    fontSize={11}
                    tickFormatter={(val) => `₹${(val / 100000).toFixed(0)}L`}
                    tickLine={false}
                    axisLine={{ stroke: "#4a4455" }}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return (
                          <div className="bg-surface-container-highest border border-primary p-sm shadow-xl text-caption font-caption">
                            <div className="text-primary font-bold font-mono-tabular uppercase mb-1">
                              {label} Reconciled
                            </div>
                            <div className="text-on-surface font-mono-tabular">
                              Gross: {formatINR(data.gross)}
                            </div>
                            <div className="text-tertiary font-mono-tabular font-bold">
                              Net: {formatINR(data.net)}
                            </div>
                            <div className="text-error font-mono-tabular">
                              Deductions: {formatINR(data.deductions)}
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Bar dataKey="gross" fill="#4a4455" radius={[2, 2, 0, 0]} maxBarSize={30} />
                  <Bar dataKey="net" fill="#d2bbff" radius={[2, 2, 0, 0]} maxBarSize={30} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Metric Footer */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-md bg-surface-container p-sm border border-outline-variant/30">
              <div className="flex flex-col">
                <span className="font-caption text-caption text-outline uppercase">
                  Total Employer Cost (CTC)
                </span>
                <span className="font-mono-tabular text-body-md-strong font-bold text-on-surface">
                  ₹91,24,500
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-caption text-caption text-outline uppercase">
                  Statutory Deductions (PF/ESI/TDS)
                </span>
                <span className="font-mono-tabular text-body-md-strong font-bold text-error">
                  ₹9,90,000
                </span>
              </div>
              <div className="flex flex-col">
                <span className="font-caption text-caption text-outline uppercase">
                  Net Disbursement Liability
                </span>
                <span className="font-mono-tabular text-body-md-strong font-bold text-tertiary">
                  ₹72,50,000
                </span>
              </div>
            </div>
          </section>

          {/* 2. ATTENDANCE & WORKFORCE SPLIT SECTION */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-lg">
            {/* Attendance Breakdown Card */}
            <section className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col justify-between gap-md shadow-sm">
              <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
                <div>
                  <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface">
                    Daily Attendance Telemetry
                  </h3>
                  <p className="font-caption text-caption text-outline">
                    Real-time biometric punch sync active
                  </p>
                </div>
                <span className="px-1.5 py-0.5 bg-tertiary-container/30 text-tertiary text-caption font-caption font-bold">
                  116 / 128 Checked-in
                </span>
              </div>

              {/* Multi-segmented Progress Bar */}
              <div className="space-y-xs">
                <div className="h-4 w-full bg-surface-container flex gap-0.5 overflow-hidden">
                  <div
                    className="bg-tertiary h-full transition-all"
                    style={{ width: "81%" }}
                    title="On-time Present (104)"
                  />
                  <div
                    className="bg-secondary h-full transition-all"
                    style={{ width: "9.4%" }}
                    title="Late check-ins (12)"
                  />
                  <div
                    className="bg-outline h-full transition-all"
                    style={{ width: "5.5%" }}
                    title="Approved Leave (7)"
                  />
                  <div
                    className="bg-error h-full transition-all"
                    style={{ width: "4.1%" }}
                    title="Unexcused Absent (5)"
                  />
                </div>
                <div className="flex items-center justify-between font-caption text-caption text-outline">
                  <span>0% Target</span>
                  <span>81% On-time</span>
                  <span>100% Roster</span>
                </div>
              </div>

              {/* Metric Micro-table */}
              <div className="grid grid-cols-2 gap-xs">
                <div className="p-xs bg-surface-container border-l-2 border-tertiary flex items-center justify-between">
                  <span className="text-caption font-caption text-on-surface">
                    Present &amp; On-Time
                  </span>
                  <span className="font-mono-tabular text-mono-tabular font-bold text-tertiary">
                    104
                  </span>
                </div>
                <div className="p-xs bg-surface-container border-l-2 border-secondary flex items-center justify-between">
                  <span className="text-caption font-caption text-on-surface">
                    Late Arrival (&gt;15m)
                  </span>
                  <span className="font-mono-tabular text-mono-tabular font-bold text-secondary">
                    12
                  </span>
                </div>
                <div className="p-xs bg-surface-container border-l-2 border-outline flex items-center justify-between">
                  <span className="text-caption font-caption text-on-surface">
                    Scheduled Leaves
                  </span>
                  <span className="font-mono-tabular text-mono-tabular font-bold text-outline">
                    7
                  </span>
                </div>
                <div className="p-xs bg-surface-container border-l-2 border-error flex items-center justify-between">
                  <span className="text-caption font-caption text-on-surface">
                    Unexplained Absent
                  </span>
                  <span className="font-mono-tabular text-mono-tabular font-bold text-error">
                    5
                  </span>
                </div>
              </div>
            </section>

            {/* Department Distribution Card */}
            <section className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col justify-between gap-md shadow-sm">
              <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
                <div>
                  <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface">
                    Department Allocation
                  </h3>
                  <p className="font-caption text-caption text-outline">
                    128 Headcount across 5 Business Units
                  </p>
                </div>
                <GitBranch className="w-4 h-4 text-outline" />
              </div>

              {/* Department Roster Bars */}
              <div className="space-y-sm">
                <div className="space-y-0.5">
                  <div className="flex justify-between text-caption font-caption">
                    <span className="text-on-surface font-semibold">Engineering &amp; Product</span>
                    <span className="font-mono-tabular text-on-surface">48 (37.5%)</span>
                  </div>
                  <div className="w-full bg-surface-container h-1.5">
                    <div className="bg-primary h-full" style={{ width: "37.5%" }} />
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="flex justify-between text-caption font-caption">
                    <span className="text-on-surface font-semibold">Enterprise Sales</span>
                    <span className="font-mono-tabular text-on-surface">32 (25.0%)</span>
                  </div>
                  <div className="w-full bg-surface-container h-1.5">
                    <div className="bg-secondary h-full" style={{ width: "25%" }} />
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="flex justify-between text-caption font-caption">
                    <span className="text-on-surface font-semibold">Operations &amp; Support</span>
                    <span className="font-mono-tabular text-on-surface">24 (18.7%)</span>
                  </div>
                  <div className="w-full bg-surface-container h-1.5">
                    <div className="bg-tertiary h-full" style={{ width: "18.7%" }} />
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="flex justify-between text-caption font-caption">
                    <span className="text-on-surface font-semibold">Finance &amp; Treasury</span>
                    <span className="font-mono-tabular text-on-surface">14 (10.9%)</span>
                  </div>
                  <div className="w-full bg-surface-container h-1.5">
                    <div className="bg-outline h-full" style={{ width: "10.9%" }} />
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="flex justify-between text-caption font-caption">
                    <span className="text-on-surface font-semibold">People &amp; Legal</span>
                    <span className="font-mono-tabular text-on-surface">10 (7.8%)</span>
                  </div>
                  <div className="w-full bg-surface-container h-1.5">
                    <div className="bg-primary-container h-full" style={{ width: "7.8%" }} />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-caption font-caption text-outline pt-xs border-t border-outline-variant/20">
                <span>Utilization Index</span>
                <span className="text-tertiary font-mono-tabular font-bold">
                  96.2% Productive
                </span>
              </div>
            </section>
          </div>

          {/* 3. ACTIVE PAYRUN IN-PROGRESS WIDGET */}
          <section className="bg-surface-container-low border border-primary/50 p-lg flex flex-col gap-md relative overflow-hidden shadow-md">
            <div className="absolute top-0 right-0 px-md py-0.5 bg-primary-container text-on-primary font-caption text-caption font-bold tracking-widest uppercase">
              Live Payrun Batch #PR-2026-09
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-md pt-xs">
              <div className="space-y-xs">
                <div className="flex items-center gap-xs">
                  <PlayCircle className="w-5 h-5 text-primary" />
                  <h3 className="font-headline-md text-headline-md font-bold text-on-surface">
                    September 2026 Regular Payrun
                  </h3>
                </div>
                <p className="font-caption text-caption text-outline">
                  Status:{" "}
                  <span className="text-tertiary font-bold">
                    Calculated — Pending Final Approval &amp; Release
                  </span>
                </p>
              </div>
              <div className="text-right">
                <div className="font-caption text-caption text-outline">
                  Estimated Net Payout
                </div>
                <div className="font-mono-metric text-headline-lg font-bold text-primary">
                  ₹72,50,000
                </div>
              </div>
            </div>

            {/* Stepper Wizard Progress */}
            <div className="space-y-xs bg-surface-container p-md border border-outline-variant/30">
              <div className="flex items-center justify-between font-caption text-caption text-on-surface">
                <span className="font-semibold text-primary uppercase">
                  Step 5 of 7: Tax &amp; Deduction Validation Complete
                </span>
                <span className="font-mono-tabular text-outline">
                  128 of 128 Employee Sheets Ready
                </span>
              </div>
              <div className="h-2 w-full bg-surface-container-highest flex gap-0.5">
                <div className="h-full bg-primary" style={{ width: "71.4%" }} />
                <div className="h-full bg-primary/20 flex-1" />
              </div>
              <div className="flex items-center justify-between text-caption font-caption text-outline pt-xs">
                <span>Phase: Biometric Lock → Overtime Calculated → TDS Applied → [Review Audit]</span>
                <span className="text-tertiary font-semibold">Zero Critical Blocking Errors</span>
              </div>
            </div>

            {/* Wizard Action Strip */}
            <div className="flex flex-wrap items-center justify-between gap-md pt-xs">
              <div className="flex items-center gap-sm text-caption font-caption text-outline">
                <CheckCircle2 className="w-4 h-4 text-tertiary" />
                <span>All bank account validations passed (128/128 IFSC verified)</span>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab("payruns")}
                className="px-lg h-row-h-dense bg-primary-container hover:bg-primary text-on-primary-container font-label-md text-label-md font-bold uppercase tracking-wider flex items-center gap-xs transition-colors shadow-sm"
              >
                <span>Continue Payrun Wizard</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-2xl">
          {/* 1. QUICK ACTIONS PANEL */}
          <section className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col gap-md shadow-sm">
            <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
              <span className="font-caption text-caption uppercase text-outline font-bold tracking-wider">
                Fast Executions
              </span>
              <span className="font-caption text-caption text-primary font-mono-tabular">
                CMD SHORTCUTS
              </span>
            </div>

            <div className="grid grid-cols-2 gap-xs">
              <button
                type="button"
                onClick={onOpenAddEmployee}
                className="p-sm bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 hover:border-primary/60 text-left transition-all group flex flex-col gap-xs"
              >
                <UserPlus className="w-4 h-4 text-primary group-hover:scale-110 transition-transform" />
                <span className="font-label-md text-label-md font-semibold text-on-surface">
                  Add Employee
                </span>
                <span className="font-caption text-caption text-outline">
                  New roster profile
                </span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("contracts")}
                className="p-sm bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 hover:border-primary/60 text-left transition-all group flex flex-col gap-xs"
              >
                <FilePlus className="w-4 h-4 text-secondary group-hover:scale-110 transition-transform" />
                <span className="font-label-md text-label-md font-semibold text-on-surface">
                  Draft Contract
                </span>
                <span className="font-caption text-caption text-outline">
                  Terms &amp; NDA bundle
                </span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("attendance")}
                className="p-sm bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 hover:border-primary/60 text-left transition-all group flex flex-col gap-xs"
              >
                <Clock className="w-4 h-4 text-tertiary group-hover:scale-110 transition-transform" />
                <span className="font-label-md text-label-md font-semibold text-on-surface">
                  Log Attendance
                </span>
                <span className="font-caption text-caption text-outline">
                  Manual override punch
                </span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("time-off")}
                className="p-sm bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 hover:border-primary/60 text-left transition-all group flex flex-col gap-xs"
              >
                <CalendarPlus className="w-4 h-4 text-error group-hover:scale-110 transition-transform" />
                <span className="font-label-md text-label-md font-semibold text-on-surface">
                  Create Leave
                </span>
                <span className="font-caption text-caption text-outline">
                  Direct slip entry
                </span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("salary-structures")}
                className="p-sm bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 hover:border-primary/60 text-left transition-all group flex flex-col gap-xs"
              >
                <PlusCircle className="w-4 h-4 text-on-surface-variant group-hover:scale-110 transition-transform" />
                <span className="font-label-md text-label-md font-semibold text-on-surface">
                  Salary Struct
                </span>
                <span className="font-caption text-caption text-outline">
                  CTC component rule
                </span>
              </button>

              <button
                type="button"
                onClick={() => onSelectTab("payruns")}
                className="p-sm bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 hover:border-primary/60 text-left transition-all group flex flex-col gap-xs"
              >
                <PlayCircle className="w-4 h-4 text-primary group-hover:scale-110 transition-transform" />
                <span className="font-label-md text-label-md font-semibold text-on-surface">
                  New Payrun
                </span>
                <span className="font-caption text-caption text-outline">
                  Ad-hoc bonus run
                </span>
              </button>
            </div>
          </section>

          {/* 2. PENDING APPROVALS & AUDIT ALERTS */}
          <section className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col gap-md shadow-sm">
            <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
              <div className="flex items-center gap-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-error" />
                <span className="font-caption text-caption uppercase text-on-surface font-bold tracking-wider">
                  Authorizations Queue
                </span>
              </div>
              <span className="px-1 bg-error-container/30 text-error font-caption text-caption font-bold">
                {authorizations.length + 1} Items Require Action
              </span>
            </div>

            {/* Dynamic Authorizations List */}
            {authorizations.map((auth) => (
              <div
                key={auth.id}
                className="bg-surface-container p-sm border border-outline-variant/30 flex flex-col gap-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-xs">
                    <span className="font-body-md-strong text-body-md-strong font-bold text-on-surface">
                      {auth.employeeName}
                    </span>
                    <span className="font-caption text-caption text-outline">
                      {auth.role}
                    </span>
                  </div>
                  <span className="px-1 bg-secondary-container/20 text-secondary font-caption text-caption border border-secondary-container/40">
                    {auth.type} • {auth.daysOrTerm}
                  </span>
                </div>
                <p className="font-caption text-caption text-on-surface-variant">
                  {auth.periodOrReason}
                </p>
                <div className="flex items-center justify-end gap-xs pt-xs border-t border-outline-variant/20">
                  <button
                    type="button"
                    onClick={() => handleRejectAuth(auth.id)}
                    className="px-sm h-6 bg-surface-container-high hover:bg-error/20 text-error font-caption text-caption font-bold uppercase transition-colors"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproveAuth(auth.id)}
                    className="px-sm h-6 bg-tertiary-container hover:bg-tertiary text-on-tertiary font-caption text-caption font-bold uppercase transition-colors"
                  >
                    Approve
                  </button>
                </div>
              </div>
            ))}

            {/* Expiry Warning Alert */}
            <div className="bg-surface-container p-sm border-l-2 border-secondary flex items-start gap-sm">
              <AlertTriangle className="w-4 h-4 text-secondary mt-0.5 shrink-0" />
              <div className="flex flex-col gap-xs">
                <div className="font-label-md text-label-md font-bold text-on-surface">
                  Contract Expiring in 5 Days
                </div>
                <p className="font-caption text-caption text-on-surface-variant">
                  Amit Mehta (Sr. Frontend Consultant). Term validity concludes Sep 30, 2026.
                </p>
                <button
                  type="button"
                  onClick={() => onSelectTab("contracts")}
                  className="font-caption text-caption text-primary hover:underline font-bold mt-0.5 text-left"
                >
                  Initiate 6-Month Renewal →
                </button>
              </div>
            </div>
          </section>

          {/* 3. RECENT ACTIVITY FEED (ENTERPRISE AUDIT LOG) */}
          <section className="bg-surface-container-low border border-outline-variant/40 p-md flex flex-col gap-md shadow-sm">
            <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
              <span className="font-caption text-caption uppercase text-outline font-bold tracking-wider">
                Audit Stream
              </span>
              <span className="font-caption text-caption text-outline">Real-time</span>
            </div>

            <div className="flex flex-col gap-md text-caption font-caption">
              {auditLogs.map((log) => {
                const colorMap = {
                  primary: "bg-primary",
                  tertiary: "bg-tertiary",
                  error: "bg-error",
                  secondary: "bg-secondary",
                };
                return (
                  <div key={log.id} className="flex items-start gap-sm">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        colorMap[log.type] || "bg-primary"
                      } mt-1 shrink-0`}
                    />
                    <div className="flex-1">
                      <p className="text-on-surface">
                        <span className="font-bold text-primary">{log.actor}</span>{" "}
                        {log.action} <span className="font-bold">{log.target}</span>.
                      </p>
                      <span className="text-outline font-mono-tabular">
                        {log.timestamp} • {log.ipAddress}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onSelectTab("settings")}
              className="text-center font-caption text-caption text-outline hover:text-on-surface pt-xs border-t border-outline-variant/20 uppercase tracking-wider"
            >
              View Full Audit Ledger (9,410 Logs) →
            </button>
          </section>
        </div>
      </div>

      {/* BOTTOM STATUS & TELEMETRY FOOTER */}
      <footer className="mt-md p-sm bg-surface-container-lowest border border-outline-variant/30 flex flex-wrap items-center justify-between text-caption font-caption text-outline">
        <div className="flex items-center gap-md">
          <span className="flex items-center gap-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
            <span>Payroll Engine v4.12.0 (Deterministic Mode)</span>
          </span>
          <span>Database Sync: 2026-09-25 14:32:10 IST</span>
        </div>
        <div className="flex items-center gap-md">
          <span>Encrypted Ledger SHA-256 Verified</span>
          <span className="text-on-surface font-mono-tabular font-bold">
            PeoplePay360 ERP Core
          </span>
        </div>
      </footer>
    </div>
  );
}
