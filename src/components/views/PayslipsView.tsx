"use client";

import React, { useState } from "react";
import { Search, Printer, Eye } from "lucide-react";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";
import { Employee } from "@/types";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatINR } from "@/lib/utils";

interface Slip {
  employee: Employee;
  basic: number;
  hra: number;
  transport: number;
  special: number;
  pf: number;
  pt: number;
  tds: number;
  gross: number;
  deductions: number;
  net: number;
  status: string;
}

function buildSlip(e: Employee, i: number): Slip {
  const basic = e.baseWage;
  const hra = Math.round(basic * 0.25);
  const transport = 3000;
  const special = Math.round(basic * 0.15);
  const gross = basic + hra + transport + special;
  const pf = Math.round(basic * 0.05);
  const pt = 200;
  const tds = Math.round(gross * 0.08);
  const deductions = pf + pt + tds;
  return {
    employee: e,
    basic,
    hra,
    transport,
    special,
    gross,
    pf,
    pt,
    tds,
    deductions,
    net: gross - deductions,
    status: i % 5 === 0 ? "Pending" : "Paid",
  };
}

export function PayslipsView() {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<Slip | null>(null);

  const slips = INITIAL_EMPLOYEES.filter((e) => e.status !== "Inactive").map(buildSlip);

  const filtered = slips.filter((s) => {
    const q = query.trim().toLowerCase();
    return (
      !q ||
      s.employee.name.toLowerCase().includes(q) ||
      s.employee.id.toLowerCase().includes(q)
    );
  });

  const columns: Column<Slip>[] = [
    {
      key: "employee",
      header: "Employee",
      render: (s) => (
        <div className="flex items-center gap-2">
          <img src={s.employee.avatar} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" />
          <div className="min-w-0">
            <div className="truncate font-medium text-pp-text">{s.employee.name}</div>
            <div className="truncate t-meta num text-pp-text-muted">{s.employee.id}</div>
          </div>
        </div>
      ),
    },
    { key: "dept", header: "Department", hideBelow: "md", render: (s) => s.employee.department },
    { key: "period", header: "Period", hideBelow: "lg", render: () => "September 2026" },
    { key: "gross", header: "Gross", numeric: true, render: (s) => formatINR(s.gross) },
    { key: "ded", header: "Deductions", numeric: true, render: (s) => formatINR(s.deductions) },
    { key: "net", header: "Net Pay", numeric: true, render: (s) => <span className="font-medium">{formatINR(s.net)}</span> },
    { key: "status", header: "Status", width: "90px", render: (s) => <StatusBadge status={s.status} /> },
    {
      key: "actions",
      header: "",
      width: "70px",
      render: (s) => (
        <Button size="sm" variant="outline" className="h-7" onClick={() => setActive(s)}>
          <Eye className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Payslips"
        description="Generated salary statements for the current payroll period."
      />

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search employee or ID"
            className="pl-8"
          />
        </div>
        <span className="ml-auto t-meta text-pp-text-muted">{filtered.length} payslips</span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(s) => s.employee.id}
        emptyMessage="No payslips found"
      />

      <Dialog open={!!active} onOpenChange={(v) => !v && setActive(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Payslip - September 2026</DialogTitle>
          </DialogHeader>

          {active && (
            <div className="space-y-4 print-container">
              <div className="grid gap-3 sm:grid-cols-2">
                <Detail label="Employee" value={active.employee.name} />
                <Detail label="Employee ID" value={active.employee.id} mono />
                <Detail label="Department" value={active.employee.department} />
                <Detail label="Job Position" value={active.employee.role} />
                <Detail label="Bank Account" value={active.employee.bankAccount} mono />
                <Detail label="PAN" value={active.employee.pan} mono />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-md border border-pp-border-light">
                  <div className="border-b border-pp-border-light bg-[#F8FAFC] px-3 py-2 t-table-head text-pp-text-secondary">
                    EARNINGS
                  </div>
                  <LineItem label="Basic Salary" value={active.basic} />
                  <LineItem label="House Rent Allowance" value={active.hra} />
                  <LineItem label="Transport Allowance" value={active.transport} />
                  <LineItem label="Special Allowance" value={active.special} />
                  <LineItem label="Gross Earnings" value={active.gross} bold />
                </div>

                <div className="rounded-md border border-pp-border-light">
                  <div className="border-b border-pp-border-light bg-[#F8FAFC] px-3 py-2 t-table-head text-pp-text-secondary">
                    DEDUCTIONS
                  </div>
                  <LineItem label="Provident Fund" value={active.pf} />
                  <LineItem label="Professional Tax" value={active.pt} />
                  <LineItem label="Income Tax (TDS)" value={active.tds} />
                  <LineItem label="Total Deductions" value={active.deductions} bold />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-pp-border bg-pp-primary-light px-4 py-3">
                <span className="t-subsection text-pp-primary">Net Payable</span>
                <span className="t-section-title num text-pp-primary">{formatINR(active.net)}</span>
              </div>

              <div className="flex justify-end no-print">
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" /> Print
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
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

function LineItem({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div
      className={
        "flex items-center justify-between border-b border-pp-border-light px-3 py-1.5 last:border-0 " +
        (bold ? "bg-[#F8FAFC] font-medium" : "")
      }
    >
      <span className="t-table text-pp-text">{label}</span>
      <span className="t-table num text-pp-text">{formatINR(value)}</span>
    </div>
  );
}
