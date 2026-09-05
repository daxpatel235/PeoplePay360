"use client";

import React, { useState } from "react";
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  Search,
  Plus,
  Radio,
  Fingerprint,
  Calendar,
  X,
  Check,
} from "lucide-react";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";
import { Department } from "@/types";

interface PunchRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  department: Department;
  shift: string;
  checkIn: string;
  checkOut: string;
  status: "On-time" | "Late" | "Leave" | "Anomaly";
  terminal: string;
}

const INITIAL_PUNCHES: PunchRecord[] = [
  {
    id: "PUNCH-101",
    employeeId: "EMP-00128",
    employeeName: "Rahul Patel",
    department: "Engineering",
    shift: "Shift A (09:00 - 18:00)",
    checkIn: "08:52:10 IST",
    checkOut: "18:08:44 IST",
    status: "On-time",
    terminal: "Reader Floor 2 - Tech Wing",
  },
  {
    id: "PUNCH-102",
    employeeId: "EMP-00127",
    employeeName: "Priya Shah",
    department: "Product",
    shift: "Shift A (09:00 - 18:00)",
    checkIn: "09:02:14 IST",
    checkOut: "18:15:02 IST",
    status: "On-time",
    terminal: "Reader Floor 1 - Main Lobby",
  },
  {
    id: "PUNCH-103",
    employeeId: "EMP-00126",
    employeeName: "Amit Mehta",
    department: "Sales",
    shift: "Shift B (10:00 - 19:00)",
    checkIn: "--:--:--",
    checkOut: "--:--:--",
    status: "Leave",
    terminal: "System PTO Roster",
  },
  {
    id: "PUNCH-104",
    employeeId: "EMP-00125",
    employeeName: "Neha Desai",
    department: "Finance",
    shift: "Shift A (09:00 - 18:00)",
    checkIn: "08:48:30 IST",
    checkOut: "18:00:19 IST",
    status: "On-time",
    terminal: "Reader Floor 3 - Treasury",
  },
  {
    id: "PUNCH-105",
    employeeId: "EMP-00124",
    employeeName: "Vikram Singh",
    department: "HR",
    shift: "Shift A (09:00 - 18:00)",
    checkIn: "09:22:45 IST",
    checkOut: "18:30:10 IST",
    status: "Late",
    terminal: "Reader Floor 1 - Main Lobby",
  },
  {
    id: "PUNCH-106",
    employeeId: "EMP-00123",
    employeeName: "Ananya Iyer",
    department: "Operations",
    shift: "Shift A (09:00 - 18:00)",
    checkIn: "08:55:00 IST",
    checkOut: "--:--:--",
    status: "Anomaly",
    terminal: "Reader Floor 2 - Floor Readers",
  },
];

export function AttendanceView() {
  const [punches, setPunches] = useState<PunchRecord[]>(INITIAL_PUNCHES);
  const [searchQuery, setSearchQuery] = useState("");
  const [isOverrideModalOpen, setIsOverrideModalOpen] = useState(false);
  const [selectedEmpOverride, setSelectedEmpOverride] = useState("EMP-00123");
  const [overrideCheckIn, setOverrideCheckIn] = useState("09:00");
  const [overrideCheckOut, setOverrideCheckOut] = useState("18:00");

  const filteredPunches = punches.filter(
    (p) =>
      p.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.employeeId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.terminal.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleApplyOverride = (e: React.FormEvent) => {
    e.preventDefault();
    setPunches((prev) =>
      prev.map((p) =>
        p.employeeId === selectedEmpOverride
          ? {
              ...p,
              checkIn: `${overrideCheckIn}:00 IST`,
              checkOut: `${overrideCheckOut}:00 IST`,
              status: "On-time",
              terminal: "Manual Override (HR Manager)",
            }
          : p
      )
    );
    setIsOverrideModalOpen(false);
  };

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <Radio className="w-4 h-4 text-tertiary animate-pulse" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              BIOMETRIC TELEMETRY // REAL-TIME MQTT FEED
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Workforce Attendance &amp; Shift Times
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Multi-floor facial recognition and optical fingerprint logs synchronized with automatic overtime calculation.
          </p>
        </div>

        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={() => setIsOverrideModalOpen(true)}
            className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-bold flex items-center gap-xs transition-colors shadow-sm"
          >
            <Clock className="w-4 h-4" />
            <span>+ Manual Punch Override</span>
          </button>
        </div>
      </div>

      {/* Real-time Status Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-md">
        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">Total Punch Events</div>
            <div className="text-headline-md font-bold text-on-surface font-mono-tabular">238 Punches</div>
          </div>
          <Fingerprint className="w-8 h-8 text-primary" />
        </div>

        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">On-Time Presence</div>
            <div className="text-headline-md font-bold text-tertiary font-mono-tabular">104 Staff</div>
          </div>
          <CheckCircle2 className="w-8 h-8 text-tertiary" />
        </div>

        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">Late Check-ins (&gt;15m)</div>
            <div className="text-headline-md font-bold text-secondary font-mono-tabular">12 Staff</div>
          </div>
          <Clock className="w-8 h-8 text-secondary" />
        </div>

        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">Reader Anomalies</div>
            <div className="text-headline-md font-bold text-error font-mono-tabular">3 Flagged</div>
          </div>
          <AlertTriangle className="w-8 h-8 text-error" />
        </div>
      </div>

      {/* Punches Stream Table */}
      <div className="bg-surface-container-low border border-outline-variant/40 shadow-sm overflow-hidden">
        <div className="p-md bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
          <span className="font-headline-sm font-bold text-on-surface">
            Live Punch Stream (Floor 1, 2, 3 IoT Readers)
          </span>
          <div className="relative w-64">
            <Search className="w-4 h-4 absolute left-sm top-1/2 -translate-y-1/2 text-outline" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search biometric logs..."
              className="h-row-h-dense w-full bg-surface pl-8 pr-sm text-body-md font-body-md text-on-surface border border-outline-variant/40 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-body-md text-body-md border-collapse">
            <thead>
              <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption uppercase tracking-wider font-semibold">
                <th className="px-md">Employee / ID</th>
                <th className="px-md">Assigned Shift</th>
                <th className="px-md font-mono-tabular">Check-In</th>
                <th className="px-md font-mono-tabular">Check-Out</th>
                <th className="px-md">Reader Terminal</th>
                <th className="px-md text-center">Status</th>
                <th className="px-md text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-none bg-surface-container-low">
              {filteredPunches.map((p) => (
                <tr
                  key={p.id}
                  className="h-row-h-default hover:bg-surface-container transition-colors border-b border-outline-variant/10"
                >
                  <td className="px-md py-xs">
                    <div className="font-bold text-on-surface">{p.employeeName}</div>
                    <div className="font-mono-tabular text-caption text-primary">{p.employeeId}</div>
                  </td>
                  <td className="px-md font-mono-tabular text-caption text-on-surface-variant">
                    {p.shift}
                  </td>
                  <td className="px-md font-mono-tabular text-on-surface font-semibold">
                    {p.checkIn}
                  </td>
                  <td className="px-md font-mono-tabular text-on-surface font-semibold">
                    {p.checkOut}
                  </td>
                  <td className="px-md text-caption text-outline font-mono-tabular">
                    {p.terminal}
                  </td>
                  <td className="px-md text-center">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold uppercase font-mono-tabular ${
                        p.status === "On-time"
                          ? "bg-tertiary-container/30 text-tertiary"
                          : p.status === "Late"
                          ? "bg-secondary-container/30 text-secondary"
                          : p.status === "Leave"
                          ? "bg-surface-container text-outline"
                          : "bg-error-container/30 text-error border border-error/50"
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="px-md text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEmpOverride(p.employeeId);
                        setIsOverrideModalOpen(true);
                      }}
                      className="text-caption text-primary hover:underline font-bold"
                    >
                      Override
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Override Modal */}
      {isOverrideModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface-container-low border border-outline-variant shadow-2xl p-xl flex flex-col gap-lg animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-outline-variant/30 pb-xs">
              <span className="font-headline-sm font-bold text-on-surface">
                Manual Punch Override
              </span>
              <button
                type="button"
                onClick={() => setIsOverrideModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleApplyOverride} className="space-y-md">
              <div className="space-y-xs">
                <label className="text-caption text-outline uppercase font-semibold">
                  Employee
                </label>
                <select
                  value={selectedEmpOverride}
                  onChange={(e) => setSelectedEmpOverride(e.target.value)}
                  className="w-full h-row-h-dense bg-surface px-sm text-body-md text-on-surface border border-outline-variant/40"
                >
                  {INITIAL_EMPLOYEES.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-sm">
                <div className="space-y-xs">
                  <label className="text-caption text-outline uppercase font-semibold">
                    In Time
                  </label>
                  <input
                    type="time"
                    value={overrideCheckIn}
                    onChange={(e) => setOverrideCheckIn(e.target.value)}
                    className="w-full h-row-h-dense bg-surface px-sm text-body-md text-on-surface border border-outline-variant/40"
                  />
                </div>
                <div className="space-y-xs">
                  <label className="text-caption text-outline uppercase font-semibold">
                    Out Time
                  </label>
                  <input
                    type="time"
                    value={overrideCheckOut}
                    onChange={(e) => setOverrideCheckOut(e.target.value)}
                    className="w-full h-row-h-dense bg-surface px-sm text-body-md text-on-surface border border-outline-variant/40"
                  />
                </div>
              </div>

              <div className="p-xs bg-surface-container text-caption text-outline">
                Audit note: Manual override punch will be signed by Sunita Sharma (HR Manager).
              </div>

              <div className="pt-sm flex justify-end gap-sm border-t border-outline-variant/30">
                <button
                  type="button"
                  onClick={() => setIsOverrideModalOpen(false)}
                  className="h-row-h-dense px-md bg-surface-container text-on-surface-variant hover:text-on-surface"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-row-h-dense px-md bg-primary-container text-on-primary-container hover:bg-primary-container/90 font-bold"
                >
                  Confirm Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
