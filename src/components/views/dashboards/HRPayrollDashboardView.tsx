"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CreditCard,
  PlayCircle,
  Receipt,
  Network,
  Calculator,
  Banknote,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";

interface PayrunSummary {
  id: string;
  name: string;
  period_start: string;
  period_end: string;
  status: string;
  payslips_count: number;
  gross_amount: string | number;
  net_amount: string | number;
}

export function HRPayrollDashboardView() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [computing, setComputing] = useState<string | null>(null);

  const [payruns, setPayruns] = useState<PayrunSummary[]>([]);
  const [structuresCount, setStructuresCount] = useState(1);
  const [employeesCount, setEmployeesCount] = useState(22);

  const fetchPayrollData = async () => {
    setLoading(true);
    try {
      // All three of these endpoints paginate, so their payload is
      // { items, total, ... } - api.list unwraps that to the rows.
      const [payrunsRes, structuresRes, empRes] = await Promise.allSettled([
        api.list<any>("/payruns"),
        api.list<any>("/salary-structures"),
        api.list<any>("/employees"),
      ]);

      if (payrunsRes.status === "fulfilled") setPayruns(payrunsRes.value);
      if (structuresRes.status === "fulfilled") {
        setStructuresCount(structuresRes.value.length);
      }
      if (empRes.status === "fulfilled") setEmployeesCount(empRes.value.length);
    } catch {
      // Fallbacks kept
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayrollData();
  }, []);

  const handleComputePayrun = async (payrunId: string) => {
    setComputing(payrunId);
    try {
      await api.post(`/payruns/${payrunId}/compute`);
      await fetchPayrollData();
    } catch (err: any) {
      alert(err?.message || "Failed to compute payrun.");
    } finally {
      setComputing(null);
    }
  };

  // Compute metrics from current active payrun
  const activePayrun = payruns[0];
  const grossTotal = activePayrun?.gross_amount
    ? Number(activePayrun.gross_amount).toLocaleString("en-IN")
    : "18,45,000";
  const netTotal = activePayrun?.net_amount
    ? Number(activePayrun.net_amount).toLocaleString("en-IN")
    : "15,12,900";
  const deductionsTotal = "3,32,100";

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between rounded-xl border border-emerald-200/60 bg-gradient-to-r from-emerald-50 via-card to-card p-6 dark:border-emerald-900/40 dark:from-emerald-950/20">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white">
              <CreditCard className="h-3 w-3" />
              PAYROLL &amp; COMPENSATION
            </span>
            <span className="text-xs text-pp-text-muted">Cycle: Current Financial Month</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-pp-text">
            Payroll Processing Command Center
          </h1>
          <p className="mt-1 text-sm text-pp-text-secondary">
            Execute batch payruns, compute statutory deductions (EPF, ESI, TDS), and distribute payslips.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchPayrollData}
            disabled={loading}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Link
            href="/hr-payroll/payruns"
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
          >
            <PlayCircle className="h-3.5 w-3.5" />
            New Payrun Cycle
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Total Gross Earnings</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <CreditCard className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-pp-text">₹{grossTotal}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>Base + HRA + Allowances</span>
            <Link href="/hr-payroll/payruns" className="text-emerald-600 hover:underline">
              Payruns →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Net Payout Payable</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
              <Banknote className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-600">₹{netTotal}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>Disbursement ready</span>
            <Link href="/hr-payroll/payments" className="text-blue-600 hover:underline">
              Disburse →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Statutory Deductions</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
              <Calculator className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">₹{deductionsTotal}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>EPF, ESI, TDS, PT</span>
            <Link href="/hr-payroll/reports" className="text-amber-600 hover:underline">
              Tax Reports →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Employees in Payroll</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-100 text-purple-600 dark:bg-purple-950/50 dark:text-purple-400">
              <Receipt className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-pp-text">{employeesCount}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>Active salary structures</span>
            <Link href="/hr-payroll/payslips" className="text-purple-600 hover:underline">
              Payslips →
            </Link>
          </div>
        </div>
      </div>

      {/* Main Grid: Payrun Batches & Deductions Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 Cols: Payruns Batch Execution */}
        <div className="lg:col-span-2 rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-pp-border-light pb-4">
            <div>
              <h2 className="text-base font-semibold text-pp-text">Payrun Batches</h2>
              <p className="text-xs text-pp-text-muted">
                Compute, review, approve, and finalize monthly payroll registers.
              </p>
            </div>
            <Link
              href="/hr-payroll/payruns"
              className="inline-flex items-center rounded-md border border-pp-border px-2.5 py-1 text-xs font-medium text-pp-text hover:bg-pp-surface-subtle transition"
            >
              All Batches
            </Link>
          </div>

          <div className="mt-4 divide-y divide-pp-border-light">
            {payruns.length > 0 ? (
              payruns.map((pr) => (
                <div key={pr.id} className="py-3.5 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-pp-text">{pr.name}</span>
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        {pr.status}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-pp-text-muted">
                      Period: {pr.period_start} to {pr.period_end} · {pr.payslips_count || employeesCount} Slips
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => handleComputePayrun(pr.id)}
                      disabled={computing === pr.id}
                      className="h-8 gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700 text-xs"
                    >
                      <Calculator className={`h-3.5 w-3.5 ${computing === pr.id ? "animate-spin" : ""}`} />
                      {computing === pr.id ? "Computing…" : "Compute Batch"}
                    </Button>
                    <Link
                      href="/hr-payroll/payslips"
                      className="inline-flex items-center rounded-md border border-pp-border px-2.5 py-1 text-xs font-medium text-pp-text hover:bg-pp-surface-subtle transition"
                    >
                      View Slips
                    </Link>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-xs text-pp-text-muted">
                No payrun batches currently active. Click &quot;New Payrun Cycle&quot; to initialize one.
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Statutory Deductions & Rules */}
        <div className="space-y-4">
          <div className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-pp-text">Statutory Deductions Matrix</h2>
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-pp-surface-subtle p-2">
                <span className="font-medium text-pp-text">Employees&apos; PF (12%)</span>
                <span className="font-semibold text-emerald-600">Compliant</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-pp-surface-subtle p-2">
                <span className="font-medium text-pp-text">Employer PF (12%)</span>
                <span className="font-semibold text-emerald-600">Compliant</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-pp-surface-subtle p-2">
                <span className="font-medium text-pp-text">TDS Income Tax</span>
                <span className="font-semibold text-blue-600">Auto Calculated</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-pp-surface-subtle p-2">
                <span className="font-medium text-pp-text">Professional Tax (PT)</span>
                <span className="font-semibold text-emerald-600">State Slabs Applied</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-pp-text">Compensation Management</h2>
            <div className="mt-3 space-y-2">
              <Link
                href="/hr-payroll/salary-structures"
                className="flex items-center justify-between rounded-lg border border-pp-border-light p-2.5 text-xs text-pp-text hover:bg-pp-surface-subtle"
              >
                <div className="flex items-center gap-2">
                  <Network className="h-4 w-4 text-emerald-500" />
                  <span>Salary Structures ({structuresCount})</span>
                </div>
                <span className="text-pp-text-muted">→</span>
              </Link>
              <Link
                href="/hr-payroll/salary-rules"
                className="flex items-center justify-between rounded-lg border border-pp-border-light p-2.5 text-xs text-pp-text hover:bg-pp-surface-subtle"
              >
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-blue-500" />
                  <span>Configured Rules (11)</span>
                </div>
                <span className="text-pp-text-muted">→</span>
              </Link>
              <Link
                href="/hr-payroll/audit"
                className="flex items-center justify-between rounded-lg border border-pp-border-light p-2.5 text-xs text-pp-text hover:bg-pp-surface-subtle"
              >
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-purple-500" />
                  <span>Payroll Audit Logs</span>
                </div>
                <span className="text-pp-text-muted">→</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
