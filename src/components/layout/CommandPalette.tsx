"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  X,
  Users,
  PlayCircle,
  Network,
  Calendar,
  CreditCard,
  FileSpreadsheet,
  ArrowRight,
  UserPlus,
} from "lucide-react";
import { NavItemKey, pathForTab } from "@/lib/nav-config";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onAddEmployee: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  onAddEmployee,
}: CommandPaletteProps) {
  const router = useRouter();
  const onSelectTab = (tab: NavItemKey) => router.push(pathForTab(tab));
  const [query, setQuery] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen) {
          onClose();
        } else {
          // Open
        }
      }
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const quickNavigations = [
    { label: "Dashboard", tab: "dashboard" as NavItemKey, icon: ArrowRight, desc: "Executive KPI telemetry & workflow" },
    { label: "Employees Roster", tab: "employees" as NavItemKey, icon: Users, desc: "Workforce directory & contracts" },
    { label: "Run Payroll Batch", tab: "payruns" as NavItemKey, icon: PlayCircle, desc: "Payrun batch execution wizard" },
    { label: "Salary Structures", tab: "salary-structures" as NavItemKey, icon: Network, desc: "CTC formulas & calculation rules" },
    { label: "Attendance Punch Records", tab: "attendance" as NavItemKey, icon: Calendar, desc: "Biometric clock-in telemetry" },
    { label: "Payslips Archive", tab: "payslips" as NavItemKey, icon: FileSpreadsheet, desc: "Printable salary slips & tax receipts" },
    { label: "Corporate Banking Payouts", tab: "payments" as NavItemKey, icon: CreditCard, desc: "NACH disbursement batches" },
  ];

  const filteredNavs = quickNavigations.filter(
    (item) =>
      item.label.toLowerCase().includes(query.toLowerCase()) ||
      item.desc.toLowerCase().includes(query.toLowerCase())
  );

  const filteredEmployees = INITIAL_EMPLOYEES.filter(
    (emp) =>
      emp.name.toLowerCase().includes(query.toLowerCase()) ||
      emp.id.toLowerCase().includes(query.toLowerCase()) ||
      emp.department.toLowerCase().includes(query.toLowerCase()) ||
      emp.role.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 bg-surface-container-lowest/80 backdrop-blur-sm flex items-start justify-center pt-20 p-4">
      <div className="w-full max-w-2xl bg-surface-container-low border border-outline-variant shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col">
        {/* Search Input Bar */}
        <div className="flex items-center px-md py-sm border-b border-outline-variant/30 bg-surface-container-lowest">
          <Search className="w-5 h-5 text-outline mr-sm" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, employee name, or module..."
            className="w-full bg-transparent text-on-surface text-body-lg font-body-lg placeholder:text-outline focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-on-surface-variant hover:text-on-surface"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Results Container */}
        <div className="max-h-96 overflow-y-auto p-sm space-y-md">
          {/* Quick Actions */}
          <div className="space-y-xs">
            <div className="px-sm text-caption font-caption text-outline uppercase tracking-wider">
              Quick Actions
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onAddEmployee();
              }}
              className="w-full flex items-center justify-between p-sm bg-surface-container hover:bg-surface-container-high transition-colors text-left"
            >
              <div className="flex items-center gap-sm">
                <div className="w-7 h-7 bg-primary-container text-on-primary flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-body-md-strong font-body-md-strong text-on-surface">
                    + Provision New Employee Record
                  </div>
                  <div className="text-caption font-caption text-on-surface-variant">
                    Open onboard drawer with biometric and CTC structure
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 bg-surface-container-high text-primary font-bold">
                ENTER
              </span>
            </button>
          </div>

          {/* Navigation Items */}
          {filteredNavs.length > 0 && (
            <div className="space-y-xs">
              <div className="px-sm text-caption font-caption text-outline uppercase tracking-wider">
                Modules &amp; Views
              </div>
              {filteredNavs.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.tab}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.tab);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between p-sm hover:bg-surface-container transition-colors text-left"
                  >
                    <div className="flex items-center gap-sm">
                      <Icon className="w-4 h-4 text-primary shrink-0" />
                      <div>
                        <div className="text-body-md font-body-md text-on-surface font-semibold">
                          {item.label}
                        </div>
                        <div className="text-caption font-caption text-outline">
                          {item.desc}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-outline" />
                  </button>
                );
              })}
            </div>
          )}

          {/* Employee Matches */}
          {query.trim() && filteredEmployees.length > 0 && (
            <div className="space-y-xs">
              <div className="px-sm text-caption font-caption text-outline uppercase tracking-wider">
                Employees ({filteredEmployees.length})
              </div>
              {filteredEmployees.slice(0, 5).map((emp) => (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => {
                    onSelectTab("employees");
                    onClose();
                  }}
                  className="w-full flex items-center justify-between p-sm hover:bg-surface-container transition-colors text-left"
                >
                  <div className="flex items-center gap-sm">
                    <img
                      src={emp.avatar}
                      alt={emp.name}
                      className="w-7 h-7 object-cover grayscale"
                    />
                    <div>
                      <div className="text-body-md font-body-md text-on-surface font-bold">
                        {emp.name}{" "}
                        <span className="font-mono-tabular text-caption font-normal text-primary">
                          ({emp.id})
                        </span>
                      </div>
                      <div className="text-caption font-caption text-outline">
                        {emp.role} • {emp.department}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-caption px-1 uppercase ${
                      emp.status === "Active"
                        ? "text-tertiary bg-tertiary-container/30"
                        : "text-secondary bg-secondary-container/30"
                    }`}
                  >
                    {emp.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="p-xs px-md bg-surface-container-lowest border-t border-outline-variant/30 flex items-center justify-between text-[11px] font-mono-tabular text-outline">
          <span>Navigate with ↑ ↓ or click</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
}
