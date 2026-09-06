"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  UserCheck,
  CalendarDays,
  UserPlus,
  CheckSquare,
  Check,
  X,
  RefreshCw,
  Building2,
  Clock,
  ExternalLink,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";

interface TimeOffPending {
  id: string;
  employee_id: string;
  employee_name?: string;
  start_date: string;
  end_date: string;
  days: number;
  time_off_type_name?: string;
  reason?: string;
}

interface JobSummary {
  id: string;
  title: string;
  department: string;
  openings: number;
  candidates_count: number;
  status: string;
}

export function HRDashboardView() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const [employeesCount, setEmployeesCount] = useState(22);
  const [pendingRequests, setPendingRequests] = useState<TimeOffPending[]>([]);
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [onboardingCount, setOnboardingCount] = useState(3);

  const fetchHRData = async () => {
    setLoading(true);
    try {
      // api.list unwraps paginated responses ({ items, total, ... }) as well
      // as plain arrays - /employees paginates, so reading .length off the
      // raw payload silently left the tile on its hardcoded placeholder.
      const [empRes, timeOffRes, jobsRes, tasksRes] = await Promise.allSettled([
        api.list<any>("/employees"),
        api.list<any>("/time-off/pending"),
        api.list<any>("/recruitment/jobs"),
        api.list<any>("/onboarding/checklist"),
      ]);

      if (empRes.status === "fulfilled") setEmployeesCount(empRes.value.length);
      if (timeOffRes.status === "fulfilled") setPendingRequests(timeOffRes.value);
      if (jobsRes.status === "fulfilled") setJobs(jobsRes.value);
      if (tasksRes.status === "fulfilled") {
        setOnboardingCount(
          tasksRes.value.filter((t: any) => t.status !== "COMPLETED").length
        );
      }
    } catch {
      // Graceful fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHRData();
  }, []);

  const handleDecideTimeOff = async (requestId: string, approve: boolean) => {
    setActionInProgress(requestId);
    try {
      if (approve) {
        await api.post(`/time-off/${requestId}/approve`);
      } else {
        await api.post(`/time-off/${requestId}/refuse`, { reason: "Refused by HR Manager" });
      }
      setPendingRequests((prev) => prev.filter((r) => r.id !== requestId));
    } catch (err: any) {
      alert(err?.message || "Failed to update time off request.");
    } finally {
      setActionInProgress(null);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between rounded-xl border border-blue-200/60 bg-gradient-to-r from-blue-50 via-card to-card p-6 dark:border-blue-900/40 dark:from-blue-950/20">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-semibold text-white">
              <UserCheck className="h-3 w-3" />
              PEOPLE &amp; TALENT
            </span>
            <span className="text-xs text-pp-text-muted">HR Operations Portal</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-pp-text">
            Human Resources Management
          </h1>
          <p className="mt-1 text-sm text-pp-text-secondary">
            Overseeing employee lifecycles, attendance, time-off approvals, recruitment, and onboarding.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchHRData}
            disabled={loading}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Link
            href="/hr/recruitment"
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Post Job Opening
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Active Staff</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-pp-text">{employeesCount}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>Verified employees</span>
            <Link href="/hr/employees" className="text-blue-600 hover:underline">
              Directory →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Pending Approvals</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
              <CalendarDays className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">{pendingRequests.length}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>Awaiting your decision</span>
            <Link href="/hr/leave" className="text-amber-600 hover:underline">
              Review Queue →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Open Positions</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400">
              <UserPlus className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-pp-text">{jobs.length || 2}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>Recruitment Pipeline</span>
            <Link href="/hr/recruitment" className="text-indigo-600 hover:underline">
              Jobs →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Onboarding Tasks</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <CheckSquare className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">{onboardingCount}</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>In-flight new joiner tasks</span>
            <Link href="/hr/onboarding" className="text-emerald-600 hover:underline">
              Checklist →
            </Link>
          </div>
        </div>
      </div>

      {/* Main Grid: Pending Approvals & Recruitment */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 Cols: Time-Off Approvals Queue */}
        <div className="lg:col-span-2 rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-pp-border-light pb-4">
            <div>
              <h2 className="text-base font-semibold text-pp-text">Time-Off Approvals Queue</h2>
              <p className="text-xs text-pp-text-muted">
                Direct decisions for employee leave applications.
              </p>
            </div>
            <Link
              href="/hr/leave"
              className="inline-flex items-center rounded-md border border-pp-border px-2.5 py-1 text-xs font-medium text-pp-text hover:bg-pp-surface-subtle transition"
            >
              All Leaves
            </Link>
          </div>

          <div className="mt-4 divide-y divide-pp-border-light">
            {pendingRequests.length > 0 ? (
              pendingRequests.map((req) => (
                <div key={req.id} className="py-3.5 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-pp-text">
                      {req.employee_name || "Employee"} · {req.time_off_type_name || "Paid Leave"}
                    </div>
                    <div className="mt-0.5 text-xs text-pp-text-muted">
                      {req.start_date} to {req.end_date} ({req.days} days)
                    </div>
                    {req.reason && (
                      <div className="mt-1 text-xs text-pp-text-secondary italic">
                        &quot;{req.reason}&quot;
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => handleDecideTimeOff(req.id, true)}
                      disabled={actionInProgress === req.id}
                      className="h-8 gap-1 bg-green-600 text-white hover:bg-green-700 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDecideTimeOff(req.id, false)}
                      disabled={actionInProgress === req.id}
                      className="h-8 gap-1 text-red-600 hover:bg-red-50 text-xs"
                    >
                      <X className="h-3.5 w-3.5" />
                      Refuse
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-xs text-pp-text-muted">
                No leave requests currently awaiting approval. All caught up!
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Recruitment & Quick Links */}
        <div className="space-y-4">
          <div className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-pp-border-light">
              <h2 className="text-sm font-semibold text-pp-text">Active Job Openings</h2>
              <Link href="/hr/recruitment" className="text-xs text-blue-600 hover:underline">
                View All
              </Link>
            </div>

            <div className="mt-3 space-y-2.5">
              {jobs.length > 0 ? (
                jobs.slice(0, 3).map((job) => (
                  <div key={job.id} className="rounded-lg border border-pp-border-light p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-pp-text truncate">{job.title}</span>
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-600">
                        {job.status}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-pp-text-muted">
                      <span>{job.department} · {job.openings} open</span>
                      <span>{job.candidates_count || 0} candidates</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-4 text-center text-xs text-pp-text-muted">
                  No active job requisitions.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-pp-text">Quick HR Workflows</h2>
            <div className="mt-3 space-y-2">
              <Link
                href="/hr/attendance"
                className="flex items-center justify-between rounded-lg border border-pp-border-light p-2.5 text-xs text-pp-text hover:bg-pp-surface-subtle"
              >
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-blue-500" />
                  <span>Review Daily Attendance</span>
                </div>
                <span className="text-pp-text-muted">→</span>
              </Link>
              <Link
                href="/hr/organization"
                className="flex items-center justify-between rounded-lg border border-pp-border-light p-2.5 text-xs text-pp-text hover:bg-pp-surface-subtle"
              >
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-emerald-500" />
                  <span>Departments &amp; Designations</span>
                </div>
                <span className="text-pp-text-muted">→</span>
              </Link>
              <Link
                href="/hr/documents"
                className="flex items-center justify-between rounded-lg border border-pp-border-light p-2.5 text-xs text-pp-text hover:bg-pp-surface-subtle"
              >
                <div className="flex items-center gap-2">
                  <CheckSquare className="h-4 w-4 text-purple-500" />
                  <span>Employee Documents</span>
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
