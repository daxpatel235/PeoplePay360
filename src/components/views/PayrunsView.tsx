"use client";

import React, { useState } from "react";
import {
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
  Download,
  ArrowRight,
  ArrowLeft,
  Search,
  Building,
  Check,
  RotateCw,
  FileCheck,
} from "lucide-react";
import { INITIAL_PAYRUN, INITIAL_EMPLOYEES } from "@/data/mock-data";
import { formatINR } from "@/lib/utils";
import { NavItemKey } from "@/components/layout/Sidebar";

interface PayrunsViewProps {
  onSelectTab: (tab: NavItemKey) => void;
}

export function PayrunsView({ onSelectTab }: PayrunsViewProps) {
  const [payrun, setPayrun] = useState(INITIAL_PAYRUN);
  const [activeStep, setActiveStep] = useState(payrun.currentStep);
  const [searchQuery, setSearchQuery] = useState("");
  const [isDisbursing, setIsDisbursing] = useState(false);
  const [disbursedSuccess, setDisbursedSuccess] = useState(false);

  const filteredEmployees = INITIAL_EMPLOYEES.filter(
    (emp) =>
      emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleNextStep = () => {
    if (activeStep < 7) {
      setActiveStep((prev) => prev + 1);
    }
  };

  const handlePrevStep = () => {
    if (activeStep > 1) {
      setActiveStep((prev) => prev - 1);
    }
  };

  const handleDisburse = () => {
    setIsDisbursing(true);
    setTimeout(() => {
      setIsDisbursing(false);
      setDisbursedSuccess(true);
      setPayrun((prev) => ({
        ...prev,
        status: "Disbursed",
        steps: prev.steps.map((s) => ({ ...s, status: "completed" })),
      }));
    }, 1200);
  };

  const handleExportNACH = () => {
    const nachRows = [
      "ACH-CR,HDFC0001245,PEOPLEPAY360 TECH CORP,20260930",
      ...INITIAL_EMPLOYEES.map(
        (emp) =>
          `CR,${emp.ifsc},${emp.bankAccount},${Math.round(emp.baseWage * 1.32)},${emp.name},${emp.id}`
      ),
    ];
    const blob = new Blob([nachRows.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `NACH_DISBURSE_PR_2026_09_${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Payrun Command Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              BATCH BATCH_CYCLE // #PR-2026-09
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            September 2026 Regular Payrun
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            7-Phase enterprise payroll compilation, biometric reconciliation, statutory withholdings, and NACH banking dispatch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-sm">
          <button
            type="button"
            onClick={handleExportNACH}
            className="h-row-h-dense px-sm bg-surface-container hover:bg-surface-container-high text-on-surface text-label-md font-label-md flex items-center gap-xs transition-colors border border-outline-variant/40"
          >
            <Download className="w-4 h-4 text-on-surface-variant" />
            <span>Export NACH Bank Payout File</span>
          </button>

          {payrun.status !== "Disbursed" ? (
            <button
              type="button"
              disabled={isDisbursing}
              onClick={handleDisburse}
              className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-label-md flex items-center gap-xs transition-colors shadow-md font-bold"
            >
              {isDisbursing ? (
                <>
                  <RotateCw className="w-4 h-4 animate-spin" />
                  <span>Transmitting to HDFC/ICICI...</span>
                </>
              ) : (
                <>
                  <Building className="w-4 h-4" />
                  <span>Release Final Bank Payout</span>
                </>
              )}
            </button>
          ) : (
            <div className="flex items-center gap-xs px-md h-row-h-dense bg-tertiary-container/30 text-tertiary font-bold text-caption uppercase border border-tertiary/40">
              <Check className="w-4 h-4" />
              <span>Batch Disbursed &amp; Reconciled</span>
            </div>
          )}
        </div>
      </div>

      {/* 7-Step Enterprise Stepper Card */}
      <section className="bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-lg">
        <div className="flex items-center justify-between border-b border-outline-variant/30 pb-sm">
          <div className="flex items-center gap-xs">
            <PlayCircle className="w-5 h-5 text-primary" />
            <h2 className="font-headline-sm text-headline-sm font-bold text-on-surface">
              Batch Execution Pipeline (Step {activeStep} of 7)
            </h2>
          </div>
          <span className="font-mono-tabular text-caption font-bold text-tertiary">
            {activeStep === 7 ? "Ready for Banking Release" : "Verification in progress"}
          </span>
        </div>

        {/* Pipeline Stepper Nodes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-xs">
          {payrun.steps.map((step) => {
            const isDone = step.stepNumber < activeStep;
            const isCurrent = step.stepNumber === activeStep;
            return (
              <div
                key={step.stepNumber}
                onClick={() => setActiveStep(step.stepNumber)}
                className={`p-sm flex flex-col justify-between transition-all cursor-pointer text-left border-l-2 ${
                  isCurrent
                    ? "bg-primary-container/20 border-primary shadow-sm"
                    : isDone
                    ? "bg-surface-container hover:bg-surface-container-high border-tertiary"
                    : "bg-surface-container/50 border-outline-variant/30 opacity-70"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-caption font-mono-tabular font-bold ${
                      isCurrent ? "text-primary" : isDone ? "text-tertiary" : "text-outline"
                    }`}
                  >
                    PHASE 0{step.stepNumber}
                  </span>
                  {isDone ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-tertiary" />
                  ) : isCurrent ? (
                    <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-outline" />
                  )}
                </div>
                <div className="font-headline-sm text-body-md font-bold text-on-surface mt-xs leading-tight line-clamp-2">
                  {step.title}
                </div>
                <div className="text-[11px] font-caption text-outline mt-1 line-clamp-2">
                  {step.description}
                </div>
              </div>
            );
          })}
        </div>

        {/* Stepper Navigation controls */}
        <div className="flex items-center justify-between pt-sm border-t border-outline-variant/20">
          <button
            type="button"
            disabled={activeStep === 1}
            onClick={handlePrevStep}
            className="h-row-h-dense px-md bg-surface-container text-on-surface hover:bg-surface-container-high disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-xs text-caption font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Previous Phase</span>
          </button>

          <span className="text-caption font-caption text-outline font-mono-tabular">
            Current: Step {activeStep} • {payrun.steps[activeStep - 1]?.title}
          </span>

          <button
            type="button"
            disabled={activeStep === 7}
            onClick={handleNextStep}
            className="h-row-h-dense px-md bg-primary-container text-on-primary-container hover:bg-primary-container/90 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-xs text-caption font-bold shadow-sm"
          >
            <span>Proceed to Next Phase</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Disbursed Confirmation Banner */}
      {disbursedSuccess && (
        <div className="p-md bg-tertiary-container/30 border border-tertiary text-on-surface flex items-center justify-between shadow-lg animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-sm">
            <CheckCircle2 className="w-6 h-6 text-tertiary" />
            <div>
              <div className="font-headline-sm font-bold text-tertiary">
                Disbursement Telemetry Completed Successfully
              </div>
              <p className="text-caption text-on-surface-variant">
                ₹72,50,000 transmitted via HDFC Corporate CMS gateway to 128 verified bank accounts. NACH batch reference: ACH-HDFC-992104.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab("payslips")}
            className="h-row-h-dense px-md bg-tertiary text-surface font-label-md font-bold uppercase shadow-sm"
          >
            View Generated Payslips →
          </button>
        </div>
      )}

      {/* Batch Calculation Ledger Table */}
      <section className="bg-surface-container-low border border-outline-variant/40 shadow-sm overflow-hidden space-y-sm">
        <div className="p-md bg-surface-container flex flex-col sm:flex-row sm:items-center justify-between gap-sm border-b border-outline-variant/30">
          <div>
            <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface">
              Payroll Allocation Ledger (128 Employee Sheets)
            </h3>
            <p className="font-caption text-caption text-outline">
              Gross wages, allowances, PF, Professional Tax, and Net liability per payee
            </p>
          </div>

          <div className="relative w-64">
            <Search className="w-4 h-4 absolute left-sm top-1/2 -translate-y-1/2 text-outline" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search payees..."
              className="h-row-h-dense w-full bg-surface pl-8 pr-sm text-body-md font-body-md text-on-surface border border-outline-variant/40 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-body-md text-body-md border-collapse">
            <thead>
              <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption text-caption uppercase tracking-wider font-semibold">
                <th className="px-md">Employee / ID</th>
                <th className="px-md">Department</th>
                <th className="px-md text-right">Base Wage</th>
                <th className="px-md text-right">Gross Earnings</th>
                <th className="px-md text-right">Deductions</th>
                <th className="px-md text-right">Net Payable</th>
                <th className="px-md">Bank Account &amp; IFSC</th>
                <th className="px-md text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-none bg-surface-container-low">
              {filteredEmployees.map((emp) => {
                const grossEmp = Math.round(emp.baseWage * 1.475);
                const dedEmp = Math.round(emp.baseWage * 0.155);
                const netEmp = grossEmp - dedEmp;
                return (
                  <tr
                    key={emp.id}
                    className="h-row-h-default hover:bg-surface-container transition-colors border-b border-outline-variant/10"
                  >
                    <td className="px-md py-xs">
                      <div className="flex items-center gap-sm">
                        <img
                          src={emp.avatar}
                          alt={emp.name}
                          className="w-7 h-7 object-cover grayscale shrink-0"
                        />
                        <div>
                          <div className="text-body-md-strong font-body-md-strong text-on-surface">
                            {emp.name}
                          </div>
                          <div className="font-mono-tabular text-caption font-caption text-primary">
                            {emp.id}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-xs py-0.5 bg-surface-container text-caption font-caption text-on-surface uppercase font-mono-tabular">
                        {emp.department}
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-on-surface tabular-nums">
                      {formatINR(emp.baseWage)}
                    </td>
                    <td className="px-md text-right font-mono-tabular text-tertiary tabular-nums font-semibold">
                      {formatINR(grossEmp)}
                    </td>
                    <td className="px-md text-right font-mono-tabular text-error tabular-nums">
                      -{formatINR(dedEmp)}
                    </td>
                    <td className="px-md text-right font-mono-tabular text-primary font-bold tabular-nums">
                      {formatINR(netEmp)}
                    </td>
                    <td className="px-md font-mono-tabular text-caption text-on-surface-variant">
                      <div>{emp.bankAccount}</div>
                      <div className="text-[10px] text-outline">{emp.ifsc}</div>
                    </td>
                    <td className="px-md text-center">
                      <span className="px-xs py-0.5 bg-tertiary-container/30 text-tertiary text-caption font-caption uppercase font-bold">
                        Verified
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Historical Payruns Archive Table */}
      <section className="bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-md">
        <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
          <span className="font-headline-sm text-headline-sm font-bold text-on-surface">
            Historical Payruns Archive
          </span>
          <span className="text-caption font-caption text-outline">
            Audit trail &amp; bank settlement receipts
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-md">
          <div className="p-md bg-surface-container border border-outline-variant/30 space-y-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-caption font-bold text-primary">
                PR-2026-08
              </span>
              <span className="px-1 bg-tertiary-container/30 text-tertiary font-caption text-[10px] font-bold uppercase">
                Disbursed
              </span>
            </div>
            <div className="font-headline-sm text-headline-sm font-bold text-on-surface">
              August 2026
            </div>
            <div className="text-caption text-outline">
              126 Employees • ₹71,90,000 Net
            </div>
            <div className="pt-xs flex items-center justify-between border-t border-outline-variant/20 text-[11px] font-mono-tabular text-outline">
              <span>Paid on 31 Aug 2026</span>
              <button
                type="button"
                onClick={handleExportNACH}
                className="text-primary hover:underline flex items-center gap-0.5"
              >
                <FileCheck className="w-3 h-3" /> Payout Ack
              </button>
            </div>
          </div>

          <div className="p-md bg-surface-container border border-outline-variant/30 space-y-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-caption font-bold text-primary">
                PR-2026-07
              </span>
              <span className="px-1 bg-tertiary-container/30 text-tertiary font-caption text-[10px] font-bold uppercase">
                Disbursed
              </span>
            </div>
            <div className="font-headline-sm text-headline-sm font-bold text-on-surface">
              July 2026
            </div>
            <div className="text-caption text-outline">
              125 Employees • ₹71,20,000 Net
            </div>
            <div className="pt-xs flex items-center justify-between border-t border-outline-variant/20 text-[11px] font-mono-tabular text-outline">
              <span>Paid on 31 Jul 2026</span>
              <button
                type="button"
                onClick={handleExportNACH}
                className="text-primary hover:underline flex items-center gap-0.5"
              >
                <FileCheck className="w-3 h-3" /> Payout Ack
              </button>
            </div>
          </div>

          <div className="p-md bg-surface-container border border-outline-variant/30 space-y-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-caption font-bold text-primary">
                PR-2026-06
              </span>
              <span className="px-1 bg-tertiary-container/30 text-tertiary font-caption text-[10px] font-bold uppercase">
                Disbursed
              </span>
            </div>
            <div className="font-headline-sm text-headline-sm font-bold text-on-surface">
              June 2026
            </div>
            <div className="text-caption text-outline">
              122 Employees • ₹70,30,000 Net
            </div>
            <div className="pt-xs flex items-center justify-between border-t border-outline-variant/20 text-[11px] font-mono-tabular text-outline">
              <span>Paid on 30 Jun 2026</span>
              <button
                type="button"
                onClick={handleExportNACH}
                className="text-primary hover:underline flex items-center gap-0.5"
              >
                <FileCheck className="w-3 h-3" /> Payout Ack
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
