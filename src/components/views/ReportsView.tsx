"use client";

import React, { useState } from "react";
import {
  TrendingUp,
  Download,
  Calendar,
  PieChart as PieChartIcon,
  BarChart3,
  FileSpreadsheet,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { formatINR } from "@/lib/utils";

const DEPT_DATA = [
  { name: "Engineering", count: 48, cost: 3420000, color: "#d2bbff" },
  { name: "Sales", count: 32, cost: 2280000, color: "#b4c5ff" },
  { name: "Operations", count: 24, cost: 1710000, color: "#68dba9" },
  { name: "Finance", count: 14, cost: 990000, color: "#958da1" },
  { name: "HR", count: 10, cost: 710000, color: "#7c3aed" },
];

const TAX_POOL_DATA = [
  { category: "Employee PF (EPFO)", amount: 256000 },
  { category: "Employer PF + EPS", amount: 256000 },
  { category: "Professional Tax (PT)", amount: 25600 },
  { category: "TDS Withholding (ITD)", amount: 452400 },
  { category: "ESIC Health Pool", amount: 42000 },
];

export function ReportsView() {
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);

  const handleDownloadPack = () => {
    setDownloadMsg("Generating Executive Audit Pack (PDF + XLSX)...");
    setTimeout(() => {
      setDownloadMsg("Report pack generated successfully.");
      setTimeout(() => setDownloadMsg(null), 3000);
    }, 1200);
  };

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              FINANCIAL INTELLIGENCE // EXECUTIVE REPORT PACK
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Workforce Cost &amp; Statutory Analytics
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Comprehensive business unit allocation, tax pool contributions, and employer liability telemetry.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadPack}
          className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-bold flex items-center gap-xs transition-colors shadow-sm"
        >
          <Download className="w-4 h-4" />
          <span>Export FY26 Tax &amp; Audit Pack</span>
        </button>
      </div>

      {downloadMsg && (
        <div className="p-sm bg-tertiary-container/30 border border-tertiary text-tertiary font-bold text-caption shadow-sm">
          {downloadMsg}
        </div>
      )}

      {/* Dual Recharts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-xl">
        {/* Chart 1: Department Cost Allocation */}
        <div className="bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-md">
          <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
            <div>
              <h3 className="font-headline-sm font-bold text-on-surface">Department Monthly Budget</h3>
              <p className="text-caption text-outline">₹91.24L Total Monthly CTC Allocation</p>
            </div>
            <PieChartIcon className="w-4 h-4 text-primary" />
          </div>

          <div className="h-64 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={DEPT_DATA}
                  dataKey="cost"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  innerRadius={50}
                  paddingAngle={3}
                >
                  {DEPT_DATA.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val: any) => formatINR(Number(val) || 0)}
                  contentStyle={{ backgroundColor: "#171f33", borderColor: "#4a4455", color: "#dae2fd" }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-xs pt-xs border-t border-outline-variant/20 text-caption font-caption">
            {DEPT_DATA.map((d) => (
              <div key={d.name} className="flex items-center gap-xs">
                <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: d.color }} />
                <span className="text-outline truncate">
                  {d.name} ({d.count})
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Chart 2: Statutory Pools */}
        <div className="bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-md">
          <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
            <div>
              <h3 className="font-headline-sm font-bold text-on-surface">Statutory Liability Pools</h3>
              <p className="text-caption text-outline">EPFO, PT, and Income Tax TDS Withholdings</p>
            </div>
            <BarChart3 className="w-4 h-4 text-tertiary" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={TAX_POOL_DATA} layout="vertical" margin={{ top: 10, right: 20, left: 40, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2d3449" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#958da1"
                  fontSize={10}
                  tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  stroke="#958da1"
                  fontSize={10}
                  width={110}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(val: any) => formatINR(Number(val) || 0)}
                  contentStyle={{ backgroundColor: "#171f33", borderColor: "#4a4455", color: "#dae2fd" }}
                />
                <Bar dataKey="amount" fill="#68dba9" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center justify-between text-caption font-mono-tabular text-outline pt-xs border-t border-outline-variant/20">
            <span>Total Monthly Statutory Escrow:</span>
            <span className="text-tertiary font-bold text-body-md">₹10,32,000</span>
          </div>
        </div>
      </div>
    </div>
  );
}
