"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  FileText,
  CalendarClock,
  Clock,
  CalendarDays,
  PlayCircle,
  Receipt,
  Network,
  Banknote,
  BarChart3,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { getRoleDashboardUrl } from "@/lib/role-routing";

const MODULES = [
  {
    icon: Users,
    title: "Employees",
    description:
      "A single directory of record — profiles, bank details, department and reporting lines — that every other module reads from.",
  },
  {
    icon: FileText,
    title: "Contracts",
    description:
      "Period-aware contract history per employee, so a payroll run always resolves the wage that was actually in force for that period.",
  },
  {
    icon: CalendarClock,
    title: "Working Schedules",
    description:
      "Define working days, hours and weekly totals once, then attach a schedule to any contract to drive attendance expectations.",
  },
  {
    icon: Clock,
    title: "Attendance",
    description:
      "Daily check-in/check-out records reconcile against the assigned schedule, replacing the default full-month assumption with reality.",
  },
  {
    icon: CalendarDays,
    title: "Time Off",
    description:
      "Leave types, allocations and approvals feed straight into payroll eligibility — paid, unpaid, and everything in between.",
  },
  {
    icon: Network,
    title: "Salary Structures",
    description:
      "Composable salary rules — basic, allowances, deductions — evaluated in sequence with a formula engine, not a spreadsheet.",
  },
  {
    icon: PlayCircle,
    title: "Payrun Wizard",
    description:
      "Eligibility preview, compute, validate, and mark-paid as one guarded workflow — each step blocks on the checks before it.",
  },
  {
    icon: Receipt,
    title: "Payslips",
    description:
      "Every computed line is explainable: see exactly how a formula, percentage or fixed rule produced each employee's net salary.",
  },
  {
    icon: Banknote,
    title: "Payments",
    description:
      "Payment records are created only once a payrun is validated, keeping disbursement traceable back to an approved run.",
  },
  {
    icon: BarChart3,
    title: "Reports & Anomalies",
    description:
      "Deterministic checks flag unusual net-salary swings, excessive overtime, or missing deductions for human review before payout.",
  },
];

const CAPABILITIES = [
  "Separation of duties by design: HR approves people, payroll pays them, and neither can do the other's job",
  "Four fixed roles — Admin, HR Payroll Manager, HR Manager, HR Payroll User — each with a set scope, enforced server-side on every request",
  "Every organization's data is isolated from every other — a real multi-tenant foundation, not a shared table with a filter",
  "Nothing is ever deleted: records are archived, cancelled or deactivated, so history and its audit trail survive",
];

export default function LandingPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, role, roleCode } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) router.replace(getRoleDashboardUrl(roleCode || role));
  }, [isLoading, isAuthenticated, role, roleCode, router]);

  return (
    <div className="min-h-screen bg-background">
      {/* Nav */}
      <header className="sticky top-0 z-10 border-b border-pp-border-light bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Logo size="md" />
          <nav className="flex items-center gap-2">
            <Button variant="ghost" nativeButton={false} render={<Link href="/login" />}>
              Sign in
            </Button>
            <Button nativeButton={false} render={<Link href="/signup" />}>
              Create your organization
              <ArrowRight />
            </Button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-14 sm:pt-24 sm:pb-20">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-pp-border bg-pp-primary-light px-3 py-1 t-secondary font-medium text-pp-primary">
            <ShieldCheck className="h-3.5 w-3.5" />
            Role-based, audit-logged, multi-tenant by design
          </div>
          <h1 className="text-[40px] leading-[46px] font-semibold tracking-tight text-pp-text sm:text-[48px] sm:leading-[54px]">
            HR and payroll,
            <br />
            run from one system of record.
          </h1>
          <p className="mx-auto mt-5 max-w-xl t-body text-pp-text-secondary">
            PeoplePay360 connects employees, contracts, attendance, and salary
            structures into a single payroll workflow — from eligibility
            check to computed payslip to recorded payment.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              size="lg"
              className="w-full sm:w-auto"
              nativeButton={false}
              render={<Link href="/signup" />}
            >
              Create your organization
              <ArrowRight />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full sm:w-auto"
              nativeButton={false}
              render={<Link href="/login" />}
            >
              Sign in to an existing account
            </Button>
          </div>
        </div>
      </section>

      {/* Business flow strip */}
      <section className="border-y border-pp-border-light bg-pp-app-bg py-10">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3 text-center">
            {[
              "Employee",
              "Contract",
              "Attendance",
              "Salary Structure",
              "Payrun",
              "Payslip",
              "Payment",
            ].map((step, i, arr) => (
              <div key={step} className="flex items-center gap-2">
                <span className="rounded-md border border-pp-border bg-pp-surface px-3 py-1.5 t-secondary font-medium text-pp-text">
                  {step}
                </span>
                {i < arr.length - 1 && (
                  <ArrowRight className="h-4 w-4 shrink-0 text-pp-text-muted" />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Modules grid */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="mx-auto mb-12 max-w-xl text-center">
          <h2 className="t-page-title text-pp-text">Every module, one payroll pipeline</h2>
          <p className="mt-2 t-body text-pp-text-secondary">
            Nothing here is a standalone form. Each module feeds the next,
            the same way it would on a real HR desk.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <div
              key={m.title}
              className="rounded-lg border border-pp-border-light bg-card p-5 transition-colors hover:border-pp-border"
            >
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md bg-pp-primary-light text-pp-primary">
                <m.icon className="h-4.5 w-4.5" />
              </div>
              <h3 className="t-subsection text-pp-text">{m.title}</h3>
              <p className="mt-1.5 t-secondary text-pp-text-secondary">{m.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Roles & access / capabilities */}
      <section className="border-t border-pp-border-light bg-pp-app-bg py-20">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-md bg-pp-primary-light text-pp-primary">
              <LayoutDashboard className="h-4.5 w-4.5" />
            </div>
            <h2 className="t-page-title text-pp-text">
              Separation of duties, enforced by the server
            </h2>
            <p className="mt-3 t-body text-pp-text-secondary">
              The account that creates an organization becomes its Admin.
              Beneath it sit two specialists who do not overlap: an HR Manager
              who runs people — hiring, contracts, schedules, leave approvals —
              and an HR Payroll Manager who runs money — payruns, payslips
              and payments. Each reads the other&apos;s data and neither can
              change it, so approval and payment are never the same pair of
              hands.
            </p>
            <ul className="mt-6 space-y-3">
              {CAPABILITIES.map((c) => (
                <li key={c} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-pp-primary" />
                  <span className="t-secondary text-pp-text-secondary">{c}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-pp-border-light bg-card p-6 shadow-sm">
            <div className="mb-4 t-table-head uppercase tracking-wide text-pp-text-muted">
              Roles in this system
            </div>
            <div className="space-y-3">
              {[
                {
                  role: "Admin",
                  desc: "No limitations. Appoints both managers, sets anyone's permissions, and reads the audit log — the only role that spans people and money.",
                },
                {
                  role: "HR Payroll Manager",
                  desc: "Runs payroll end to end — computes payruns, validates them, releases payments, and owns salary structures and rules. Reads people data; approves nothing.",
                },
                {
                  role: "HR Manager",
                  desc: "Runs people end to end — employees, contracts, schedules, attendance, and approves or refuses time off. Reads payroll; never runs it.",
                },
                {
                  role: "HR Payroll User",
                  desc: "Self-service only — own profile, own payslips, own time-off requests, and a direct line to the manager they report to.",
                },
              ].map((r) => (
                <div
                  key={r.role}
                  className="rounded-md border border-pp-border-light p-3.5"
                >
                  <div className="t-label text-pp-text">{r.role}</div>
                  <div className="mt-1 t-secondary text-pp-text-secondary">{r.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="mx-auto max-w-6xl px-6 py-20 text-center">
        <h2 className="t-page-title text-pp-text">Set up your organization</h2>
        <p className="mx-auto mt-2 max-w-md t-body text-pp-text-secondary">
          Create an account for your company and its founding Admin in under a
          minute.
        </p>
        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            size="lg"
            className="w-full sm:w-auto"
            nativeButton={false}
            render={<Link href="/signup" />}
          >
            Create your organization
            <ArrowRight />
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="w-full sm:w-auto"
            nativeButton={false}
            render={<Link href="/login" />}
          >
            Sign in
          </Button>
        </div>
      </section>

      <footer className="border-t border-pp-border-light py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 sm:flex-row">
          <Logo size="sm" />
          <p className="t-meta text-pp-text-muted">
            PeoplePay360 · HR &amp; Payroll Management
          </p>
        </div>
      </footer>
    </div>
  );
}
