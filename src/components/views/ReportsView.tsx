"use client";

import React from "react";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts";
import { Download } from "lucide-react";
import { FINANCIAL_TRENDS, INITIAL_EMPLOYEES } from "@/data/mock-data";
import { PageShell, PageHeader, Section, KpiCard } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { formatINR, formatINRCompact } from "@/lib/utils";
import { toast } from "sonner";

const AXIS = { fontSize: 12, fill: "#6B6B6B" };
const TOOLTIP = {
  contentStyle: {
    fontSize: 12,
    borderRadius: 6,
    border: "1px solid #D9D9D9",
    boxShadow: "none",
  },
};
const PIE_COLORS = ["#714B67", "#1976D2", "#2E7D32", "#ED6C02", "#8A8A8A", "#5F3F56"];

export function ReportsView() {
  const trend = FINANCIAL_TRENDS.map((d) => ({
    month: d.month,
    Gross: Math.round(d.gross / 100000),
    Net: Math.round(d.net / 100000),
  }));

  const byDept = Object.entries(
    INITIAL_EMPLOYEES.reduce<Record<string, number>>((acc, e) => {
      acc[e.department] = (acc[e.department] ?? 0) + 1;
      return acc;
    }, {})
  ).map(([name, value]) => ({ name, value }));

  const costByDept = Object.entries(
    INITIAL_EMPLOYEES.reduce<Record<string, number>>((acc, e) => {
      acc[e.department] = (acc[e.department] ?? 0) + e.ctcAnnual;
      return acc;
    }, {})
  ).map(([name, value]) => ({ name, Cost: Math.round(value / 100000) }));

  const totalCtc = INITIAL_EMPLOYEES.reduce((s, e) => s + e.ctcAnnual, 0);

  return (
    <PageShell>
      <PageHeader
        title="Reports"
        description="Payroll cost analysis and workforce distribution."
        actions={
          <Button variant="outline" onClick={() => toast.success("Report exported")}>
            <Download className="h-4 w-4" /> Export
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Annual CTC" value={formatINRCompact(totalCtc)} />
        <KpiCard label="Avg CTC / Employee" value={formatINRCompact(Math.round(totalCtc / INITIAL_EMPLOYEES.length))} />
        <KpiCard label="Headcount" value={INITIAL_EMPLOYEES.length} />
        <KpiCard label="Departments" value={byDept.length} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Payroll Trend (Rs Lakh)">
          <div className="rounded-md border border-pp-border-light bg-card p-4">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={trend} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E8E8" vertical={false} />
                <XAxis dataKey="month" tick={AXIS} axisLine={{ stroke: "#D9D9D9" }} tickLine={false} />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} />
                <Tooltip {...TOOLTIP} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="Gross" stroke="var(--chart-1)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="Net" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Section>

        <Section title="Headcount by Department">
          <div className="rounded-md border border-pp-border-light bg-card p-4">
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={byDept}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={85}
                  paddingAngle={2}
                >
                  {byDept.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip {...TOOLTIP} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Section>
      </div>

      <Section title="Annual Cost by Department (Rs Lakh)">
        <div className="rounded-md border border-pp-border-light bg-card p-4">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={costByDept} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E8E8E8" vertical={false} />
              <XAxis dataKey="name" tick={AXIS} axisLine={{ stroke: "#D9D9D9" }} tickLine={false} />
              <YAxis tick={AXIS} axisLine={false} tickLine={false} />
              <Tooltip {...TOOLTIP} />
              <Bar dataKey="Cost" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Section>
    </PageShell>
  );
}
