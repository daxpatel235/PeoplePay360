"use client";

import React, { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  Plus,
  Bell,
  HelpCircle,
  ChevronRight,
  Sun,
  Moon,
  CheckCircle2,
  AlertTriangle,
  FileCheck,
} from "lucide-react";
import { breadcrumbForTab, tabForPath } from "@/lib/nav-config";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";

interface HeaderProps {
  onOpenCommandPalette: () => void;
  onQuickAction: () => void;
}

export function Header({ onOpenCommandPalette, onQuickAction }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const activeTab = tabForPath(pathname ?? "/dashboard");
  const [showNotifications, setShowNotifications] = useState(false);
  const { resolvedMode, setMode } = useTheme();
  const { user } = useAuth();

  const toggleTheme = () => {
    setMode(resolvedMode === "dark" ? "light" : "dark");
  };

  return (
    <header className="fixed top-0 left-sidebar-w right-0 h-header-h bg-surface-container-low/95 backdrop-blur-md border-b border-outline-variant/30 z-40 px-xl flex items-center justify-between">
      {/* Breadcrumbs */}
      <div className="flex items-center gap-md min-w-0">
        <div className="flex items-center gap-xs text-caption font-caption text-outline truncate">
          <span
            className="hover:text-on-surface cursor-pointer"
            onClick={() => router.push("/dashboard")}
          >
            Platform
          </span>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-on-surface-variant">Workspace</span>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-primary uppercase tracking-wider font-semibold truncate">
            {breadcrumbForTab(activeTab)}
          </span>
        </div>
      </div>

      {/* Global Actions */}
      <div className="flex items-center gap-md">
        {/* Search Bar / ⌘K Trigger */}
        <div
          onClick={onOpenCommandPalette}
          className="relative flex items-center cursor-pointer group"
        >
          <Search className="w-4 h-4 absolute left-sm text-outline group-hover:text-primary transition-colors pointer-events-none" />
          <div className="h-row-h-dense w-64 md:w-80 bg-surface border border-outline-variant pl-8 pr-12 text-body-md font-body-md text-outline flex items-center group-hover:border-primary/60 transition-colors">
            Search employees, payruns, slips...
          </div>
          <kbd className="absolute right-sm text-[10px] font-mono-tabular px-1.5 py-0.5 bg-surface-container border border-outline-variant text-on-surface-variant rounded-xs">
            ⌘K
          </kbd>
        </div>

        {/* Quick Action Button */}
        <div className="flex items-center gap-xs">
          <button
            type="button"
            onClick={onQuickAction}
            className="h-row-h-dense px-sm bg-primary-container text-on-primary-container text-label-md font-label-md flex items-center gap-xs hover:bg-primary-container/90 transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Quick Action</span>
          </button>

          <div className="h-4 w-px bg-outline-variant/40 mx-xs hidden sm:block" />

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            className="w-8 h-8 flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
            title="Toggle theme mode"
          >
            {resolvedMode === "dark" ? (
              <Sun className="w-4 h-4 text-secondary" />
            ) : (
              <Moon className="w-4 h-4 text-primary" />
            )}
          </button>

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowNotifications(!showNotifications)}
              className="w-8 h-8 flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors relative"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              <span className="absolute top-1 right-1 w-3.5 h-3.5 bg-error text-on-error text-[9px] font-bold flex items-center justify-center rounded-full">
                3
              </span>
            </button>

            {/* Notification Drawer Popover */}
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 bg-surface-container-low border border-outline-variant shadow-2xl p-md z-50 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center justify-between pb-xs border-b border-outline-variant/30 mb-sm">
                  <span className="font-headline-sm text-headline-sm text-on-surface">
                    Audit Alerts
                  </span>
                  <span className="text-[10px] font-mono-tabular text-primary">
                    3 UNRESOLVED
                  </span>
                </div>
                <div className="space-y-sm text-caption font-caption">
                  <div className="p-xs bg-surface-container border-l-2 border-primary flex items-start gap-xs">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-on-surface">
                        Payrun #PR-2026-09 Ready
                      </div>
                      <div className="text-on-surface-variant">
                        Calculations reconciled for 128 employees.
                      </div>
                    </div>
                  </div>
                  <div className="p-xs bg-surface-container border-l-2 border-secondary flex items-start gap-xs">
                    <AlertTriangle className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-on-surface">
                        Contract Expiring (5d)
                      </div>
                      <div className="text-on-surface-variant">
                        Amit Mehta&apos;s consultant agreement ends Sep 30.
                      </div>
                    </div>
                  </div>
                  <div className="p-xs bg-surface-container border-l-2 border-error flex items-start gap-xs">
                    <FileCheck className="w-4 h-4 text-error shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-on-surface">
                        Shift Check-Out Anomaly
                      </div>
                      <div className="text-on-surface-variant">
                        3 missed biometric punch records on Floor 2.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Help Button */}
          <button
            type="button"
            onClick={() =>
              alert(
                "PeoplePay360 Enterprise ERP v4.12.0\nDeterministic Payroll Calculation Engine\nCompliant with Indian Tax Regimes FY 2026-27"
              )
            }
            className="w-8 h-8 flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
            title="System Documentation"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {/* User Avatar */}
        <div className="flex items-center pl-xs border-l border-outline-variant/30">
          <img
            alt="Profile"
            className="w-8 h-8 rounded-full object-cover ring-1 ring-primary/40 cursor-pointer"
            src={user?.avatar}
            onClick={() => router.push("/settings")}
          />
        </div>
      </div>
    </header>
  );
}
