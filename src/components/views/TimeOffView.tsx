"use client";

import React, { useState } from "react";
import {
  CalendarDays,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Check,
  X,
  PlaneTakeoff,
  HeartPulse,
  Coffee,
} from "lucide-react";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";

interface LeaveRequestItem {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  role: string;
  leaveType: "Paid Leave (PTO)" | "Sick Leave" | "Casual Leave";
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
}

const INITIAL_REQUESTS: LeaveRequestItem[] = [
  {
    id: "LEAVE-001",
    employeeId: "EMP-00128",
    employeeName: "Rahul Patel",
    department: "Engineering",
    role: "Lead Eng",
    leaveType: "Paid Leave (PTO)",
    startDate: "28 Sep 2026",
    endDate: "30 Sep 2026",
    days: 3,
    reason: "Family obligation requiring out-of-station travel",
    status: "Pending",
  },
  {
    id: "LEAVE-002",
    employeeId: "EMP-00127",
    employeeName: "Priya Shah",
    department: "Product",
    role: "QA Analyst",
    leaveType: "Sick Leave",
    startDate: "25 Sep 2026",
    endDate: "25 Sep 2026",
    days: 1,
    reason: "Fever & medical consultation (Prescription uploaded)",
    status: "Pending",
  },
  {
    id: "LEAVE-003",
    employeeId: "EMP-00126",
    employeeName: "Amit Mehta",
    department: "Sales",
    role: "Enterprise Account Exec",
    leaveType: "Casual Leave",
    startDate: "22 Sep 2026",
    endDate: "23 Sep 2026",
    days: 2,
    reason: "Personal urgent legal errand",
    status: "Approved",
  },
];

export function TimeOffView() {
  const [requests, setRequests] = useState<LeaveRequestItem[]>(INITIAL_REQUESTS);
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [newLeaveEmp, setNewLeaveEmp] = useState("EMP-00128");
  const [newLeaveType, setNewLeaveType] = useState<"Paid Leave (PTO)" | "Sick Leave" | "Casual Leave">("Paid Leave (PTO)");
  const [newLeaveStart, setNewLeaveStart] = useState("2026-10-05");
  const [newLeaveEnd, setNewLeaveEnd] = useState("2026-10-06");
  const [newLeaveReason, setNewLeaveReason] = useState("");

  const handleApprove = (id: string) => {
    setRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: "Approved" } : r))
    );
  };

  const handleReject = (id: string) => {
    setRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: "Rejected" } : r))
    );
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = INITIAL_EMPLOYEES.find((e) => e.id === newLeaveEmp) || INITIAL_EMPLOYEES[0];
    const newReq: LeaveRequestItem = {
      id: `LEAVE-00${requests.length + 1}`,
      employeeId: emp.id,
      employeeName: emp.name,
      department: emp.department,
      role: emp.role,
      leaveType: newLeaveType,
      startDate: newLeaveStart,
      endDate: newLeaveEnd,
      days: 2,
      reason: newLeaveReason || "Personal leave request",
      status: "Approved",
    };
    setRequests([newReq, ...requests]);
    setIsApplyModalOpen(false);
    setNewLeaveReason("");
  };

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-2 h-2 rounded-full bg-secondary" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              WORKFORCE // TIME OFF &amp; LEAVE BALANCES
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Leave Quotas &amp; Absence Requests
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Company leave policies, statutory maternity/paternity guidelines, and automated encashment accruals.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsApplyModalOpen(true)}
          className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-bold flex items-center gap-xs transition-colors shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Apply for Leave</span>
        </button>
      </div>

      {/* Quota Balance Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-md">
        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">Paid Leave (PTO) Pool</div>
            <div className="text-headline-md font-bold text-on-surface font-mono-tabular">18.5 Days Avg</div>
            <div className="text-caption text-tertiary">Accrues 1.75 days / mo</div>
          </div>
          <PlaneTakeoff className="w-8 h-8 text-primary" />
        </div>

        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">Sick &amp; Medical Leave</div>
            <div className="text-headline-md font-bold text-secondary font-mono-tabular">12.0 Days Allocated</div>
            <div className="text-caption text-outline">Certificate required &gt; 2d</div>
          </div>
          <HeartPulse className="w-8 h-8 text-secondary" />
        </div>

        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">Casual &amp; Optional Holidays</div>
            <div className="text-headline-md font-bold text-tertiary font-mono-tabular">6.0 Days Per Year</div>
            <div className="text-caption text-outline">Non-encashable annual</div>
          </div>
          <Coffee className="w-8 h-8 text-tertiary" />
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-surface-container-low border border-outline-variant/40 shadow-sm overflow-hidden">
        <div className="p-md bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
          <span className="font-headline-sm font-bold text-on-surface">
            Leave Authorizations Queue ({requests.filter((r) => r.status === "Pending").length} Pending)
          </span>
          <span className="font-mono-tabular text-caption text-outline">
            SLA: 24 Hours Response
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-body-md text-body-md border-collapse">
            <thead>
              <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption uppercase tracking-wider font-semibold">
                <th className="px-md">Employee / Role</th>
                <th className="px-md">Leave Category</th>
                <th className="px-md">Dates &amp; Duration</th>
                <th className="px-md">Reason Given</th>
                <th className="px-md text-center">Status</th>
                <th className="px-md text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-none bg-surface-container-low">
              {requests.map((r) => (
                <tr
                  key={r.id}
                  className="h-row-h-default hover:bg-surface-container transition-colors border-b border-outline-variant/10"
                >
                  <td className="px-md py-xs">
                    <div className="font-bold text-on-surface">{r.employeeName}</div>
                    <div className="text-caption text-outline">
                      {r.role} • {r.department}
                    </div>
                  </td>
                  <td className="px-md">
                    <span className="px-xs py-0.5 bg-surface-container text-caption font-caption text-secondary uppercase font-mono-tabular font-semibold">
                      {r.leaveType}
                    </span>
                  </td>
                  <td className="px-md font-mono-tabular text-caption text-on-surface-variant">
                    <div>
                      {r.startDate} → {r.endDate}
                    </div>
                    <div className="text-tertiary font-bold">{r.days} Working Days</div>
                  </td>
                  <td className="px-md text-caption text-on-surface-variant max-w-xs truncate">
                    {r.reason}
                  </td>
                  <td className="px-md text-center">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold uppercase font-mono-tabular ${
                        r.status === "Approved"
                          ? "bg-tertiary-container/30 text-tertiary"
                          : r.status === "Rejected"
                          ? "bg-error-container/30 text-error"
                          : "bg-secondary-container/30 text-secondary border border-secondary"
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="px-md text-right">
                    {r.status === "Pending" ? (
                      <div className="flex items-center justify-end gap-xs">
                        <button
                          type="button"
                          onClick={() => handleReject(r.id)}
                          className="px-sm h-6 bg-surface-container-high hover:bg-error/20 text-error font-caption font-bold uppercase transition-colors"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApprove(r.id)}
                          className="px-sm h-6 bg-tertiary-container hover:bg-tertiary text-on-tertiary font-caption font-bold uppercase transition-colors"
                        >
                          Approve
                        </button>
                      </div>
                    ) : (
                      <span className="text-caption text-outline font-mono-tabular">Resolved</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Apply Leave Modal */}
      {isApplyModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface-container-low border border-outline-variant shadow-2xl p-xl flex flex-col gap-lg animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
              <span className="font-headline-sm font-bold text-on-surface">Apply for Time Off</span>
              <button
                type="button"
                onClick={() => setIsApplyModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleApply} className="space-y-md">
              <div className="space-y-xs">
                <label className="text-caption text-outline uppercase font-semibold">Employee</label>
                <select
                  value={newLeaveEmp}
                  onChange={(e) => setNewLeaveEmp(e.target.value)}
                  className="w-full h-row-h-dense bg-surface px-sm text-body-md text-on-surface border border-outline-variant/40"
                >
                  {INITIAL_EMPLOYEES.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-xs">
                <label className="text-caption text-outline uppercase font-semibold">Leave Category</label>
                <select
                  value={newLeaveType}
                  onChange={(e) =>
                    setNewLeaveType(e.target.value as "Paid Leave (PTO)" | "Sick Leave" | "Casual Leave")
                  }
                  className="w-full h-row-h-dense bg-surface px-sm text-body-md text-on-surface border border-outline-variant/40"
                >
                  <option value="Paid Leave (PTO)">Paid Leave (PTO)</option>
                  <option value="Sick Leave">Sick Leave</option>
                  <option value="Casual Leave">Casual Leave</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-sm">
                <div className="space-y-xs">
                  <label className="text-caption text-outline uppercase font-semibold">Start Date</label>
                  <input
                    type="date"
                    value={newLeaveStart}
                    onChange={(e) => setNewLeaveStart(e.target.value)}
                    className="w-full h-row-h-dense bg-surface px-sm text-body-md text-on-surface border border-outline-variant/40"
                  />
                </div>
                <div className="space-y-xs">
                  <label className="text-caption text-outline uppercase font-semibold">End Date</label>
                  <input
                    type="date"
                    value={newLeaveEnd}
                    onChange={(e) => setNewLeaveEnd(e.target.value)}
                    className="w-full h-row-h-dense bg-surface px-sm text-body-md text-on-surface border border-outline-variant/40"
                  />
                </div>
              </div>

              <div className="space-y-xs">
                <label className="text-caption text-outline uppercase font-semibold">Reason / Justification</label>
                <textarea
                  rows={2}
                  value={newLeaveReason}
                  onChange={(e) => setNewLeaveReason(e.target.value)}
                  placeholder="State reason for absence..."
                  className="w-full bg-surface p-sm text-body-md text-on-surface border border-outline-variant/40 focus:outline-none"
                />
              </div>

              <div className="pt-sm flex justify-end gap-sm border-t border-outline-variant/30">
                <button
                  type="button"
                  onClick={() => setIsApplyModalOpen(false)}
                  className="h-row-h-dense px-md bg-surface-container text-on-surface-variant hover:text-on-surface"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-row-h-dense px-md bg-primary-container text-on-primary-container hover:bg-primary-container/90 font-bold"
                >
                  Submit Application
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
