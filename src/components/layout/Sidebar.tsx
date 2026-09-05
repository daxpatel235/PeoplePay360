"use client";

import React, { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { LogOut, ChevronsUpDown, Check } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { NAV_SECTIONS, pathForTab, tabForPath, NavItemKey } from "@/lib/nav-config";
import { useAuth } from "@/context/AuthContext";
import { DEMO_ACCOUNTS } from "@/data/mock-data";
import { Role } from "@/types";

export type { NavItemKey } from "@/lib/nav-config";

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const activeTab = tabForPath(pathname ?? "/dashboard");
  const { user, can, switchRole, logout } = useAuth();
  const [showRoleSwitcher, setShowRoleSwitcher] = useState(false);

  if (!user) return null;

  const handleSelectTab = (tab: NavItemKey) => {
    router.push(pathForTab(tab));
  };

  return (
    <aside className="fixed left-0 top-0 h-screen w-sidebar-w bg-surface-container-low border-r border-outline-variant/30 z-50 flex flex-col justify-between select-none">
      <div className="flex flex-col h-full overflow-hidden">
        {/* Brand Header */}
        <div className="h-header-h px-lg border-b border-outline-variant/30 flex items-center justify-between bg-surface-container-lowest shrink-0">
          <Logo size="md" />
          <span className="px-1.5 py-0.5 bg-surface-container border border-outline-variant/50 text-[10px] font-caption text-primary uppercase font-mono-tabular tracking-wider">
            ERP
          </span>
        </div>

        {/* Scrollable Navigation */}
        <nav className="flex-1 overflow-y-auto px-sm py-md space-y-md">
          {NAV_SECTIONS.map((section) => {
            const visibleItems = section.items.filter((item) => can(item.permission));
            if (visibleItems.length === 0) return null;
            return (
              <div key={section.title} className="space-y-xs">
                <div className="px-sm text-caption font-caption text-outline uppercase tracking-wider">
                  {section.title}
                </div>
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleSelectTab(item.key)}
                      className={`relative w-full flex items-center justify-between px-sm h-row-h-dense transition-colors text-left text-body-md font-body-md ${
                        isActive
                          ? "text-on-primary-container font-body-md-strong"
                          : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="sidebar-active-pill"
                          className="absolute inset-0 bg-primary-container border-l-2 border-primary shadow-sm"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        />
                      )}
                      <div className="relative z-10 flex items-center gap-sm">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </div>

      {/* User Profile Footer */}
      <div className="relative p-md border-t border-outline-variant/30 bg-surface-container-lowest shrink-0">
        {showRoleSwitcher && (
          <div className="absolute bottom-full left-md right-md mb-2 bg-surface-container-low border border-outline-variant shadow-2xl p-xs z-50">
            <div className="px-sm py-1 text-caption font-caption text-outline uppercase tracking-wider">
              Demo: switch role
            </div>
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => {
                  switchRole(acc.role as Role);
                  setShowRoleSwitcher(false);
                }}
                className="w-full flex items-center justify-between px-sm py-2 text-body-md font-body-md text-on-surface hover:bg-surface-container-high transition-colors text-left"
              >
                <span>{acc.role}</span>
                {acc.role === user.role && <Check className="w-3.5 h-3.5 text-primary" />}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowRoleSwitcher((s) => !s)}
            className="flex items-center gap-sm min-w-0 text-left group"
            title="Switch demo role"
          >
            <div className="relative shrink-0">
              <img
                alt={user.name}
                className="w-8 h-8 rounded-full object-cover ring-1 ring-primary/40"
                src={user.avatar}
              />
              <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-tertiary ring-1 ring-surface" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-body-md-strong font-body-md-strong text-on-surface truncate">
                {user.name}
              </div>
              <div className="flex items-center gap-xs">
                <span className="text-[10px] font-caption px-1 bg-secondary-container/30 text-secondary border border-secondary-container/50 leading-tight uppercase">
                  {user.role}
                </span>
              </div>
            </div>
            <ChevronsUpDown className="w-3.5 h-3.5 text-on-surface-variant group-hover:text-on-surface shrink-0" />
          </button>
          <button
            type="button"
            className="p-1.5 text-on-surface-variant hover:text-error hover:bg-surface-container-high transition-colors"
            title="Sign out"
            onClick={() => {
              logout();
              router.push("/login");
            }}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
