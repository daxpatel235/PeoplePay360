"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  User,
  Clock,
  CalendarDays,
  Receipt,
  CheckCircle2,
  AlertCircle,
  Bell,
  ArrowRight,
  Download,
  Send,
  Calendar,
  Sparkles,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function UserDashboardView() {
  const { user } = useAuth();
  const [clockedIn, setClockedIn] = useState(false);
  const [clockInTime, setClockInTime] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<string>("");
  const [leaveType, setLeaveType] = useState("Paid Leave");
  const [leaveDays, setLeaveDays] = useState("1");
  const [leaveReason, setLeaveReason] = useState("");
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [leaveSuccessMsg, setLeaveSuccessMsg] = useState("");

  const [notifications, setNotifications] = useState<any[]>([]);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    // Fetch user notifications
    api.get<any[]>("/notifications")
      .then((res) => {
        if (Array.isArray(res)) setNotifications(res.slice(0, 3));
      })
      .catch(() => {});
  }, []);

  const handleToggleClock = () => {
    if (!clockedIn) {
      setClockedIn(true);
      setClockInTime(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } else {
      setClockedIn(false);
      setClockInTime(null);
    }
  };

  const handleQuickApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingLeave(true);
    setLeaveSuccessMsg("");
    try {
      // In demo, simulate successful submission
      await new Promise((r) => setTimeout(r, 600));
      setLeaveSuccessMsg(`Submitted ${leaveDays} day(s) ${leaveType} for manager review!`);
      setLeaveReason("");
    } catch {
      // Fallback
    } finally {
      setSubmittingLeave(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Banner with User Greeting & Attendance Clock */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between rounded-xl border border-amber-200/60 bg-gradient-to-r from-amber-50/70 via-card to-card p-6 dark:border-amber-900/40 dark:from-amber-950/20">
        <div className="flex items-center gap-4">
          <img
            src={user?.avatar || "https://api.dicebear.com/7.x/initials/svg?seed=User"}
            alt=""
            className="h-16 w-16 rounded-full border-2 border-amber-300 shadow-sm object-cover"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2.5 py-0.5 text-xs font-semibold text-white">
                <User className="h-3 w-3" />
                EMPLOYEE PORTAL
              </span>
              <span className="text-xs text-pp-text-muted">ID: EMP-00128</span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-pp-text">
              Welcome back, {user?.name || "Employee"}!
            </h1>
            <p className="text-xs text-pp-text-secondary">
              Software Engineer · Engineering Department · {user?.organizationName || "PeoplePay360"}
            </p>
          </div>
        </div>

        {/* Live Attendance Clock-In Widget */}
        <div className="flex items-center gap-4 rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div>
            <div className="text-[11px] font-medium text-pp-text-muted uppercase tracking-wider">
              Live Work Timer
            </div>
            <div className="font-mono text-xl font-bold text-pp-text">
              {currentTime || "09:30:00 AM"}
            </div>
            <div className="text-[11px] text-pp-text-secondary">
              {clockedIn ? (
                <span className="text-green-600 font-medium">Clocked in at {clockInTime}</span>
              ) : (
                <span>Standard shift: 09:30 - 18:30</span>
              )}
            </div>
          </div>

          <Button
            onClick={handleToggleClock}
            className={`h-11 px-5 text-xs font-semibold transition ${
              clockedIn
                ? "bg-red-600 text-white hover:bg-red-700"
                : "bg-green-600 text-white hover:bg-green-700"
            }`}
          >
            <Clock className="h-4 w-4 mr-1.5" />
            {clockedIn ? "Clock Out" : "Clock In"}
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Paid Leave Balance</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
              <CalendarDays className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-pp-text">
            14 <span className="text-sm font-normal text-pp-text-muted">days remaining</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>Annual quota: 18 days</span>
            <Link href="/user/leave" className="text-blue-600 hover:underline">
              Leave History →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Sick Leave Balance</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
              <Calendar className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-pp-text">
            7 <span className="text-sm font-normal text-pp-text-muted">days remaining</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>Annual quota: 10 days</span>
            <Link href="/user/leave" className="text-amber-600 hover:underline">
              Details →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-pp-text-muted">Latest Net Pay Credited</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <Receipt className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">₹68,500</div>
          <div className="mt-1 flex items-center justify-between text-xs text-pp-text-secondary">
            <span>September 2026 Payrun</span>
            <Link href="/user/payslips" className="text-emerald-600 hover:underline">
              My Payslips →
            </Link>
          </div>
        </div>
      </div>

      {/* Main Grid: Payslip Preview & Quick Leave Apply */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 Cols: Latest Payslip & Recent Requests */}
        <div className="lg:col-span-2 space-y-6">
          {/* Latest Payslip Preview */}
          <div className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-pp-border-light pb-3">
              <div>
                <h2 className="text-base font-semibold text-pp-text">Latest Payslip Summary</h2>
                <p className="text-xs text-pp-text-muted">Pay Period: September 2026 · Slip: PS-202609-00128</p>
              </div>
              <Link
                href="/user/payslips"
                className="inline-flex items-center gap-1.5 rounded-md border border-pp-border px-2.5 py-1 text-xs font-medium text-pp-text hover:bg-pp-surface-subtle transition"
              >
                <Download className="h-3.5 w-3.5" />
                View PDF Slip
              </Link>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
              <div className="rounded-lg bg-pp-surface-subtle p-3">
                <span className="text-pp-text-muted block">Gross Earnings</span>
                <span className="text-base font-bold text-pp-text mt-1 block">₹80,000</span>
                <span className="text-[11px] text-pp-text-secondary">Basic + HRA + Allowances</span>
              </div>
              <div className="rounded-lg bg-pp-surface-subtle p-3">
                <span className="text-pp-text-muted block">Total Deductions</span>
                <span className="text-base font-bold text-amber-600 mt-1 block">₹11,500</span>
                <span className="text-[11px] text-pp-text-secondary">EPF: ₹4,800 · TDS: ₹6,500 · PT: ₹200</span>
              </div>
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-3 border border-emerald-200/50">
                <span className="text-emerald-700 dark:text-emerald-300 block font-medium">Net Take-Home</span>
                <span className="text-base font-bold text-emerald-600 mt-1 block">₹68,500</span>
                <span className="text-[11px] text-emerald-600/80">Direct Deposit · HDFC Bank</span>
              </div>
            </div>
          </div>

          {/* Recent Leave Requests */}
          <div className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-pp-border-light pb-3">
              <h2 className="text-base font-semibold text-pp-text">My Recent Time-Off Requests</h2>
              <Link href="/user/leave" className="text-xs text-blue-600 hover:underline">
                View All
              </Link>
            </div>

            <div className="mt-3 divide-y divide-pp-border-light text-xs">
              <div className="py-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-pp-text">Casual Leave (2 days)</div>
                  <div className="text-pp-text-muted">15 Oct 2026 - 16 Oct 2026 · Personal appointment</div>
                </div>
                <span className="rounded-full bg-green-100 text-green-700 px-2.5 py-0.5 text-[10px] font-semibold dark:bg-green-950/50 dark:text-green-300">
                  Approved
                </span>
              </div>

              <div className="py-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-pp-text">Paid Vacation (3 days)</div>
                  <div className="text-pp-text-muted">02 Nov 2026 - 04 Nov 2026 · Family travel</div>
                </div>
                <span className="rounded-full bg-amber-100 text-amber-700 px-2.5 py-0.5 text-[10px] font-semibold dark:bg-amber-950/50 dark:text-amber-300">
                  Submitted (In Review)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Col: Quick Leave Application & Notifications */}
        <div className="space-y-4">
          <form
            onSubmit={handleQuickApplyLeave}
            className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm"
          >
            <h2 className="text-sm font-semibold text-pp-text flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-amber-500" />
              Quick Leave Request
            </h2>
            <p className="mt-1 text-xs text-pp-text-muted">
              Submit a request directly to your HR Manager.
            </p>

            <div className="mt-3 space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Leave Type</Label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value)}
                  className="w-full rounded-md border border-pp-border-light bg-background p-2 text-xs"
                >
                  <option value="Paid Leave">Paid Leave (14 days available)</option>
                  <option value="Sick Leave">Sick Leave (7 days available)</option>
                  <option value="Casual Leave">Casual Leave (4 days available)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Duration (Days)</Label>
                <Input
                  type="number"
                  min="1"
                  max="14"
                  value={leaveDays}
                  onChange={(e) => setLeaveDays(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Reason / Note</Label>
                <Input
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="e.g. Doctor appointment, family occasion"
                  className="h-8 text-xs"
                  required
                />
              </div>

              {leaveSuccessMsg && (
                <div className="rounded bg-green-50 p-2 text-xs text-green-700 font-medium">
                  {leaveSuccessMsg}
                </div>
              )}

              <Button
                type="submit"
                disabled={submittingLeave}
                className="w-full bg-pp-primary text-white hover:bg-pp-primary-dark text-xs h-8 gap-1.5 mt-2"
              >
                <Send className="h-3.5 w-3.5" />
                {submittingLeave ? "Submitting…" : "Submit Request"}
              </Button>
            </div>
          </form>

          {/* User Notifications */}
          <div className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-pp-border-light">
              <h2 className="text-sm font-semibold text-pp-text flex items-center gap-1.5">
                <Bell className="h-4 w-4 text-blue-500" />
                Notifications
              </h2>
              <Link href="/user/notifications" className="text-xs text-blue-600 hover:underline">
                All
              </Link>
            </div>

            <div className="mt-3 space-y-2.5">
              {notifications.length > 0 ? (
                notifications.map((n) => (
                  <div key={n.id} className="rounded-lg bg-pp-surface-subtle p-2.5 text-xs">
                    <div className="font-semibold text-pp-text">{n.title}</div>
                    <div className="text-[11px] text-pp-text-muted mt-0.5">{n.message}</div>
                  </div>
                ))
              ) : (
                <div className="rounded-lg bg-pp-surface-subtle p-2.5 text-xs">
                  <div className="font-semibold text-pp-text">Welcome to PeoplePay360!</div>
                  <div className="text-[11px] text-pp-text-muted mt-0.5">
                    Your employee self-service portal is ready. Check your timesheet and payslips here.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
