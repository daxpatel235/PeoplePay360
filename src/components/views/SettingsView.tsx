"use client";

import React, { useState } from "react";
import { Check } from "lucide-react";
import { PageShell, PageHeader, Section, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import { DEMO_ACCOUNTS } from "@/data/mock-data";
import { Role } from "@/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ROLE_SCOPE: { role: Role; scope: string }[] = [
  { role: "Admin", scope: "Full platform access including user administration" },
  { role: "HR Manager", scope: "Employees, contracts, schedules, attendance, leave approvals" },
  { role: "HR Payroll User", scope: "Salary structures and rules, payrun drafting, payslips" },
  { role: "HR Payroll Manager", scope: "Payroll operations plus payrun approval and disbursement" },
];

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
  return (
    <div className="max-w-3xl space-y-5">
      <Section title="Company Information">
        <div className="grid gap-3 rounded-md border border-pp-border-light bg-card p-4 sm:grid-cols-2">
          <Field label="Legal Name" defaultValue="PeoplePay360 Technologies India Pvt. Ltd." />
          <Field label="Corporate Identity Number" defaultValue="U72200KA2021PTC148902" />
          <Field label="Registered Address" defaultValue="Electronic City Phase 1, Bengaluru 560100" />
          <Field label="Primary Bank" defaultValue="HDFC Bank Corporate CMS" />
        </div>
      </Section>

      <div className="flex justify-end">
        <Button onClick={() => toast.success("Organization settings saved")}>
          <Check className="h-4 w-4" /> Save Changes
        </Button>
      </div>
    </div>
  );
}

function PayrollTab() {
  const [regime, setRegime] = useState("new");

  return (
    <div className="max-w-3xl space-y-5">
      <Section title="Income Tax Regime (FY 2026-27)">
        <div className="space-y-2">
          {[
            {
              id: "new",
              title: "New Tax Regime (Section 115BAC)",
              desc: "Standard deduction Rs 75,000, revised slabs, no exemption proofs required.",
            },
            {
              id: "old",
              title: "Old Tax Regime",
              desc: "Requires proof declarations for HRA, 80C, 80D, and home loan interest.",
            },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRegime(opt.id)}
              className={cn(
                "flex w-full items-start gap-3 rounded-md border p-3 text-left transition-colors",
                regime === opt.id
                  ? "border-pp-primary bg-pp-primary-light"
                  : "border-pp-border bg-card hover:bg-[#FAFAFA]"
              )}
            >
              <span
                className={cn(
                  "mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2",
                  regime === opt.id ? "border-pp-primary bg-pp-primary" : "border-pp-border"
                )}
              />
              <span>
                <span className="block t-body font-medium text-pp-text">{opt.title}</span>
                <span className="block t-secondary text-pp-text-secondary">{opt.desc}</span>
              </span>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Statutory Contributions">
        <div className="grid gap-3 rounded-md border border-pp-border-light bg-card p-4 sm:grid-cols-2">
          <Field label="EPFO Establishment Code" defaultValue="MH/BAN/0042918/000" />
          <Field label="ESIC Wage Ceiling (Rs)" defaultValue="21000" />
          <div className="space-y-1.5">
            <Label className="t-label text-pp-text">Professional Tax State</Label>
            <Select defaultValue="Karnataka">
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Karnataka">Karnataka (Rs 200/mo)</SelectItem>
                <SelectItem value="Maharashtra">Maharashtra (Rs 200/mo)</SelectItem>
                <SelectItem value="Telangana">Telangana (Rs 200/mo)</SelectItem>
                <SelectItem value="Tamil Nadu">Tamil Nadu (semi-annual)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Field label="Payroll Cut-off Day" defaultValue="25" />
        </div>
      </Section>

      <div className="flex justify-end">
        <Button onClick={() => toast.success("Payroll configuration saved")}>
          <Check className="h-4 w-4" /> Save Changes
        </Button>
      </div>
    </div>
  );
}

function AccessTab() {
  const { user, switchRole } = useAuth();

  return (
    <div className="max-w-3xl space-y-5">
      <Section title="Current Session">
        <div className="flex items-center gap-3 rounded-md border border-pp-border-light bg-card p-4">
          <img src={user?.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />
          <div className="min-w-0 flex-1">
            <div className="t-body font-medium text-pp-text">{user?.name}</div>
            <div className="t-secondary text-pp-text-secondary">{user?.email}</div>
          </div>
          <StatusBadge status={user?.role ?? "-"} tone="primary" />
        </div>
      </Section>

      <Section title="Roles &amp; Permissions">
        <div className="divide-y divide-pp-border-light rounded-md border border-pp-border-light bg-card">
          {ROLE_SCOPE.map((r) => {
            const isCurrent = user?.role === r.role;
            const account = DEMO_ACCOUNTS.find((a) => a.role === r.role);
            return (
              <div key={r.role} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="t-body font-medium text-pp-text">{r.role}</div>
                  <div className="t-secondary text-pp-text-secondary">{r.scope}</div>
                </div>
                {isCurrent ? (
                  <StatusBadge status="Current" tone="success" />
                ) : (
                  account && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        switchRole(r.role);
                        toast.success("Switched to " + r.role);
                      }}
                    >
                      Switch
                    </Button>
                  )
                )}
              </div>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

function Field({ label, defaultValue }: { label: string; defaultValue: string }) {
  return (
    <div className="space-y-1.5">
      <Label className="t-label text-pp-text">{label}</Label>
      <Input defaultValue={defaultValue} />
    </div>
  );
}
