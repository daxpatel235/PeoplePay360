"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, Users, Calculator, Wallet } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { DEMO_ACCOUNTS } from "@/data/mock-data";
import { Role } from "@/types";
import { cn } from "@/lib/utils";

const ROLE_ICON: Record<Role, React.ElementType> = {
  Admin: Crown,
  "HR Manager": Users,
  "HR Payroll User": Calculator,
  "HR Payroll Manager": Wallet,
};

const ROLE_SCOPE: Record<Role, string> = {
  Admin: "Full access including user administration",
  "HR Manager": "Employees, contracts, schedules, attendance, leave",
  "HR Payroll User": "Salary structures, payrun drafting, payslips",
  "HR Payroll Manager": "Payroll plus approvals and disbursement",
};

export default function LoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, login } = useAuth();
  const [selectedId, setSelectedId] = useState(DEMO_ACCOUNTS[1].id);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated) router.replace("/dashboard");
  }, [isLoading, isAuthenticated, router]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    login(selectedId);
    router.push("/dashboard");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Logo size="lg" />
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-pp-border-light bg-card p-6"
        >
          <div className="mb-1 t-section-title text-pp-text">Sign in</div>
          <p className="mb-4 t-secondary text-pp-text-secondary">
            Select a demo account to continue. No password required.
          </p>

          <div className="space-y-2">
            {DEMO_ACCOUNTS.map((acc) => {
              const Icon = ROLE_ICON[acc.role as Role];
              const selected = selectedId === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => setSelectedId(acc.id)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-md border p-3 text-left transition-colors",
                    selected
                      ? "border-pp-primary bg-pp-primary-light"
                      : "border-pp-border bg-card hover:bg-[#FAFAFA]"
                  )}
                >
                  <Icon
                    className={cn(
                      "mt-0.5 h-[18px] w-[18px] shrink-0",
                      selected ? "text-pp-primary" : "text-pp-text-muted"
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block text-[14px] font-medium",
                        selected ? "text-pp-primary" : "text-pp-text"
                      )}
                    >
                      {acc.role}
                    </span>
                    <span className="block t-meta text-pp-text-secondary">
                      {acc.name} · {ROLE_SCOPE[acc.role as Role]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <Button type="submit" className="mt-5 w-full" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <p className="mt-4 text-center t-meta text-pp-text-muted">
          PeoplePay360 · HR &amp; Payroll Management
        </p>
      </div>
    </div>
  );
}
