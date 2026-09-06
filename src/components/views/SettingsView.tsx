"use client";

import React, { useState } from "react";
import { PageShell, PageHeader, Section, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { Role } from "@/types";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const ROLE_SCOPE: Record<Role, string> = {
  Admin:
    "Unlimited — every HR and payroll action, plus the audit log",
  "HR Payroll Manager":
    "Payroll end to end — payruns, payslips, payments and salary configuration. Reads people data; cannot approve leave or write contracts",
  "HR Manager":
    "People end to end — employees, contracts, schedules, attendance and leave approvals. Reads payroll; cannot run it",
  User:
    "Self-service only — My Workspace: own profile, payslips, time-off and notifications",
  "HR Payroll User":
    "Self-service only — My Workspace: own profile, payslips, time-off and notifications",
};

export function SettingsView() {
  const [tab, setTab] = useState("organization");

  return (
    <PageShell>
      <PageHeader
        title="Settings"
        description="Organization profile, payroll compliance, and access configuration."
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v ?? "organization")}>
        <TabsList>
          <TabsTrigger value="organization">Organization</TabsTrigger>
          <TabsTrigger value="payroll">Payroll Engine</TabsTrigger>
          <TabsTrigger value="access">Access &amp; Roles</TabsTrigger>
        </TabsList>

        <TabsContent value="organization" className="mt-4">
          <OrganizationTab />
        </TabsContent>
        <TabsContent value="payroll" className="mt-4">
          <PayrollTab />
        </TabsContent>
        <TabsContent value="access" className="mt-4">
          <AccessTab />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}

function OrganizationTab() {
  const { user } = useAuth();

  return (
    <div className="max-w-3xl space-y-5">
      <Section title="Company Information">
        <div className="rounded-md border border-pp-border-light bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <ReadOnlyField label="Organization" value={user?.organizationName ?? "-"} />
          </div>
          <p className="mt-3 t-secondary text-pp-text-secondary">
            Registered company details - identity number, address and banking - are
            not yet stored by the backend, so they cannot be edited here. The
            organization name is set at registration.
          </p>
        </div>
      </Section>
    </div>
  );
}

function PayrollTab() {
  const { can } = useAuth();

  return (
    <div className="max-w-3xl space-y-5">
      <Section title="How Payroll Is Configured">
        <div className="rounded-md border border-pp-border-light bg-card p-4 space-y-3">
          <p className="t-secondary text-pp-text-secondary">
            There are no global payroll switches in this system. Every amount a
            payslip shows - allowances, provident fund, professional tax, income
            tax - comes from a salary rule on the structure assigned to the
            employee&apos;s contract, and the engine evaluates those rules at payrun
            time. That keeps each figure traceable to a specific, versioned rule
            rather than to a hidden setting.
          </p>
          <p className="t-secondary text-pp-text-secondary">
            To change how pay is calculated, edit the rules on the relevant salary
            structure. Existing payslips are never affected: each one stores an
            immutable snapshot of the rules that produced it.
          </p>
          {can("salary:view") && (
            <div className="flex gap-2 pt-1">
              <Link href="/salary-structures">
                <Button variant="outline" size="sm">
                  Salary Structures <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <Link href="/salary-rules">
                <Button variant="outline" size="sm">
                  Salary Rules <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          )}
        </div>
      </Section>

      <Section title="Working Schedules">
        <div className="rounded-md border border-pp-border-light bg-card p-4 space-y-3">
          <p className="t-secondary text-pp-text-secondary">
            Working schedules determine expected hours for attendance and the
            working-day count payroll prorates against. Leave taken in hours is
            costed from the employee&apos;s actual scheduled hours for each day.
          </p>
          {can("schedule:view") && (
            <Link href="/working-schedules">
              <Button variant="outline" size="sm">
                Working Schedules <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          )}
        </div>
      </Section>
    </div>
  );
}

function AccessTab() {
  const { user } = useAuth();

  return (
    <div className="max-w-3xl space-y-5">
      <Section title="Current Session">
        <div className="flex items-center gap-3 rounded-md border border-pp-border-light bg-card p-4">
          <img src={user?.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />
          <div className="min-w-0 flex-1">
            <div className="t-body font-medium text-pp-text">{user?.name}</div>
            <div className="t-secondary text-pp-text-secondary">{user?.email}</div>
          </div>
          <StatusBadge status={user?.role ?? "Employee"} tone="primary" />
        </div>
        {user?.role && (
          <p className="mt-2 t-secondary text-pp-text-secondary">
            {ROLE_SCOPE[user.role]}
          </p>
        )}
      </Section>

      <Section title="Roles &amp; Access">
        <div className="rounded-md border border-pp-border-light bg-card p-4 t-secondary text-pp-text-secondary">
          Access is governed by four fixed roles — Admin, HR Manager, HR Payroll
          Manager and HR Payroll User — each with a set scope that cannot be
          changed. Roles are assigned when an account is created.
        </div>
      </Section>
    </div>
  );
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1.5">
      <Label className="t-label text-pp-text">{label}</Label>
      <div className="t-body text-pp-text">{value}</div>
    </div>
  );
}
