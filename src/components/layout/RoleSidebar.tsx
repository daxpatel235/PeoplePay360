"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, ChevronsUpDown, Shield, UserCheck, CreditCard, User, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { RoleNavSection } from "@/lib/nav/admin-nav";
import { useAuth } from "@/context/AuthContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Logo } from "@/components/brand/Logo";

interface RoleSidebarProps {
  sections: RoleNavSection[];
  portalTitle: string;
  portalBadge: string;
  badgeClassName: string;
  portalIcon?: React.ReactNode;
}

export function RoleSidebar({
  sections,
  portalTitle,
  portalBadge,
  badgeClassName,
  portalIcon,
}: RoleSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();

  if (!user) return null;

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-sidebar-w flex-col border-r border-pp-border-light bg-sidebar">
      {/* Brand & Portal Type */}
      <div className="flex flex-col shrink-0 border-b border-pp-border-light px-3 py-2.5">
        <div className="flex items-center justify-between">
          <Logo size="sm" />
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border",
              badgeClassName
            )}
          >
            {portalIcon}
            {portalBadge}
          </span>
        </div>
        <div className="mt-1 text-[11px] font-medium text-pp-text-muted truncate">
          {portalTitle}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {sections.map((section, si) => {
          return (
            <div key={section.title ?? `group-${si}`} className={cn(si > 0 && "mt-4")}>
              {section.title && (
                <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-pp-text-muted">
                  {section.title}
                </div>
              )}
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    pathname === item.href ||
                    (item.href.length > 6 && pathname?.startsWith(item.href + "/"));
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "flex h-8 items-center justify-between rounded-md px-2 text-[13px] font-medium transition-colors",
                          isActive
                            ? "bg-pp-primary-light text-pp-primary font-semibold"
                            : "text-pp-text-secondary hover:bg-[#F1F5F9] hover:text-pp-text"
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon className={cn("h-[16px] w-[16px] shrink-0", isActive ? "text-pp-primary" : "text-pp-text-muted")} />
                          <span className="truncate">{item.title}</span>
                        </div>
                        {item.badge && (
                          <span className="ml-1 shrink-0 rounded bg-pp-primary/10 px-1.5 py-0.2 text-[10px] font-semibold text-pp-primary">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* User Footer */}
      <div className="shrink-0 border-t border-pp-border-light p-2">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[#F1F5F9]">
            <img
              src={user.avatar}
              alt=""
              className="h-7 w-7 shrink-0 rounded-full object-cover border border-pp-border-light"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-pp-text">
                {user.name}
              </span>
              <span className="block truncate text-[11px] text-pp-text-muted">
                {user.role || "User"}
              </span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-pp-text-muted" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56">
            <div className="px-2 py-1.5 text-xs text-pp-text-secondary border-b border-pp-border-light">
              <p className="font-semibold text-pp-text">{user.name}</p>
              <p className="truncate text-pp-text-muted">{user.email}</p>
            </div>
            <DropdownMenuItem
              onClick={() => router.push("/user/dashboard")}
              className="text-[13px]"
            >
              <User className="h-3.5 w-3.5 mr-2" />
              My Employee Self-Service
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                logout();
                router.push("/login");
              }}
              className="text-[13px] text-pp-error focus:text-pp-error"
            >
              <LogOut className="h-3.5 w-3.5 mr-2" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
