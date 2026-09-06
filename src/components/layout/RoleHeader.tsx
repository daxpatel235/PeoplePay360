"use client";

import React, { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search, Bell, HelpCircle, Shield, Building2, User } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Breadcrumb } from "@/components/erp";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";

function formatSegment(seg: string): string {
  return seg
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function RoleHeader({
  onOpenCommandPalette,
  roleTitle,
}: {
  onOpenCommandPalette?: () => void;
  roleTitle: string;
}) {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  // Generate clean breadcrumbs based on pathname
  const segments = pathname.split("/").filter(Boolean);
  const breadcrumbs = [
    { label: "PeoplePay360", href: `/${segments[0] || "user"}/dashboard` },
    ...segments.map((seg, idx) => ({
      label: formatSegment(seg),
      href: "/" + segments.slice(0, idx + 1).join("/"),
    })),
  ];

  const fetchUnread = useCallback(async () => {
    try {
      const res = await api.get<{ unread_count: number }>("/notifications/unread-count");
      if (res && typeof res.unread_count === "number") {
        setUnreadCount(res.unread_count);
      }
    } catch {
      // Non-critical background ping
    }
  }, []);

  useEffect(() => {
    fetchUnread();
    const interval = setInterval(fetchUnread, 30000);
    return () => clearInterval(interval);
  }, [fetchUnread]);

  return (
    <header className="fixed left-sidebar-w right-0 top-0 z-30 flex h-header-h items-center justify-between gap-4 border-b border-pp-border-light bg-card px-6">
      <div className="flex items-center gap-3">
        <Breadcrumb items={breadcrumbs} />
      </div>

      <div className="flex items-center gap-3">
        {/* Search trigger */}
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="relative hidden md:block"
            aria-label="Search"
          >
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-pp-text-muted" />
            <Input
              readOnly
              placeholder="Quick search (⌘K)…"
              className="h-8 w-60 cursor-pointer pl-8 text-[12px] bg-background"
            />
          </button>
        )}

        {/* Organization Name Pill */}
        {user?.organizationName && (
          <div className="hidden lg:flex items-center gap-1.5 rounded-full border border-pp-border-light bg-pp-surface-subtle px-2.5 py-1 text-[11px] font-medium text-pp-text-secondary">
            <Building2 className="h-3 w-3 text-pp-text-muted" />
            <span>{user.organizationName}</span>
          </div>
        )}

        {/* Notification Bell */}
        <Button
          variant="ghost"
          size="icon"
          className="relative h-8 w-8 text-pp-text-secondary hover:text-pp-text"
          aria-label="Notifications"
          onClick={() => {
            if (pathname.startsWith("/admin")) router.push("/admin/settings");
            else if (pathname.startsWith("/hr-payroll")) router.push("/hr-payroll/settings");
            else if (pathname.startsWith("/hr")) router.push("/hr/settings");
            else router.push("/user/notifications");
          }}
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-pp-error px-0.5 text-[9px] font-semibold text-white">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>

        {/* Help icon */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-pp-text-secondary hover:text-pp-text"
          aria-label="Help"
          onClick={() => router.push(pathname.startsWith("/admin") ? "/admin/settings" : "/user/settings")}
        >
          <HelpCircle className="h-4 w-4" />
        </Button>
      </div>
    </header>
  );
}
