"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, ChevronsUpDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_SECTIONS, pathForTab, tabForPath } from "@/lib/nav-config";
import { useAuth } from "@/context/AuthContext";
import { DEMO_ACCOUNTS } from "@/data/mock-data";
import { Role } from "@/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Logo } from "@/components/brand/Logo";

export type { NavItemKey } from "@/lib/nav-config";

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const activeTab = tabForPath(pathname ?? "/dashboard");
  const { user, can, switchRole, logout } = useAuth();

  if (!user) return null;

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-sidebar-w flex-col border-r border-pp-border-light bg-sidebar">
      {/* Brand */}
      <div className="flex h-header-h shrink-0 items-center border-b border-pp-border-light px-3">
        <Logo size="sm" />
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {NAV_SECTIONS.map((section, si) => {
          const visible = section.items.filter((item) => can(item.permission));
          if (visible.length === 0) return null;
          return (
            <div key={section.title ?? `group-${si}`} className={cn(si > 0 && "mt-4")}>
              {section.title && (
                <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-pp-text-muted">
                  {section.title}
                </div>
              )}
              <ul className="space-y-0.5">
                {visible.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.key;
                  return (
                    <li key={item.key}>
                      <Link
                        href={pathForTab(item.key)}
                        className={cn(
                          "flex h-8 items-center gap-2 rounded-md px-2 text-[14px] font-medium transition-colors",
                          isActive
                            ? "bg-pp-primary-light text-pp-primary"
                            : "text-pp-text-secondary hover:bg-[#F5F5F5] hover:text-pp-text"
                        )}
                      >
                        <Icon className="h-[17px] w-[17px] shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* User */}
      <div className="shrink-0 border-t border-pp-border-light p-2">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[#F5F5F5]">
            <img
              src={user.avatar}
              alt=""
              className="h-7 w-7 shrink-0 rounded-full object-cover"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-pp-text">
                {user.name}
              </span>
              <span className="block truncate text-[12px] text-pp-text-muted">
                {user.role}
              </span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-pp-text-muted" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56">
            <DropdownMenuLabel className="text-[12px] font-normal text-pp-text-muted">
              Switch role (demo)
            </DropdownMenuLabel>
            {DEMO_ACCOUNTS.map((acc) => (
              <DropdownMenuItem
                key={acc.id}
                onClick={() => switchRole(acc.role as Role)}
                className="text-[13px]"
              >
                <span className="flex-1">{acc.role}</span>
                {acc.role === user.role && <Check className="h-3.5 w-3.5 text-pp-primary" />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                logout();
                router.push("/login");
              }}
              className="text-[13px] text-pp-error focus:text-pp-error"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
