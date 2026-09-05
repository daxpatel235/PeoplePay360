"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Check, ArrowRight, Lock } from "lucide-react";
import { INITIAL_PAYRUN } from "@/data/mock-data";
import { PayrunBatch } from "@/types";
import { PageShell, PageHeader, Section, KpiCard, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { formatINR, cn } from "@/lib/utils";
import { toast } from "sonner";

export function PayrunsView() {
  const router = useRouter();
  const { can } = useAuth();
  const canRun = can("payrun:run");
  const canApprove = can("payrun:approve");

  const [payrun, setPayrun] = useState<PayrunBatch>(INITIAL_PAYRUN);

  const advance = () => {
    setPayrun((prev) => {
      if (prev.currentStep >= prev.totalSteps) return prev;
      const nextStep = prev.currentStep + 1;
      return {
        ...prev,
        currentStep: nextStep,
        steps: prev.steps.map((s) =>
          s.stepNumber < nextStep
            ? { ...s, status: "completed" }
            : s.stepNumber === nextStep
            ? { ...s, status: "active" }
            : s
        ),
      };
    });
    toast.success("Payrun step completed");
  };

  const approve = () => {
    setPayrun((prev) => ({ ...prev, status: "Approved" }));
    toast.success("Payrun approved for disbursement");
  };

  return (
    <PageShell>
      <PageHeader
        title="Payruns"
        description="Process monthly payroll batches through validation to disbursement."
        actions={
          <>
            {canRun && payrun.currentStep < payrun.totalSteps && (
              <Button onClick={advance}>
                <Play className="h-4 w-4" /> Run Next Step
              </Button>
            )}
            {canApprove && payrun.status !== "Approved" && (
              <Button variant="outline" onClick={approve}>
                <Check className="h-4 w-4" /> Approve Payrun
              </Button>
            )}
          </>
        }
      />

      <div className="rounded-md border border-pp-border-light bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="t-section-title text-pp-text">{payrun.batchNumber}</span>
              <StatusBadge status={payrun.status} />
            </div>
            <div className="t-secondary text-pp-text-secondary">
              {payrun.period} · {payrun.totalEmployees} employees
            </div>
          </div>
          <div className="t-secondary num text-pp-text-secondary">
            Step {payrun.currentStep} of {payrun.totalSteps}
          </div>
        </div>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded bg-[#E2E8F0]">
          <div
            className="h-full rounded bg-pp-primary transition-all"
            style={{ width: (payrun.currentStep / payrun.totalSteps) * 100 + "%" }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Employees" value={payrun.totalEmployees} />
        <KpiCard label="Gross Amount" value={formatINR(payrun.grossAmount)} />
        <KpiCard label="Deductions" value={formatINR(payrun.deductionsAmount)} tone="warning" />
        <KpiCard label="Net Payable" value={formatINR(payrun.netAmount)} tone="success" />
      </div>

      <Section
        title="Processing Steps"
        actions={
          <Button variant="ghost" size="sm" onClick={() => router.push("/payslips")}>
            View payslips <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        }
      >
        <div className="divide-y divide-pp-border-light rounded-md border border-pp-border-light bg-card">
          {payrun.steps.map((step) => (
            <div key={step.stepNumber} className="flex items-start gap-3 p-3">
              <div
                className={cn(
                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                  step.status === "completed"
                    ? "bg-pp-success-bg text-pp-success"
                    : step.status === "active"
                    ? "bg-pp-primary text-white"
                    : "bg-[#F1F5F9] text-pp-text-muted"
                )}
              >
                {step.status === "completed" ? <Check className="h-3 w-3" /> : step.stepNumber}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="t-body font-medium text-pp-text">{step.title}</span>
                  {step.status === "active" && <StatusBadge status="Processing" tone="info" />}
                </div>
                <div className="t-secondary text-pp-text-secondary">{step.description}</div>
              </div>
              {step.status === "pending" && (
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-pp-text-muted" />
              )}
            </div>
          ))}
        </div>
      </Section>
    </PageShell>
  );
}
