"use client";

import React, { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search, Bell, HelpCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Breadcrumb } from "@/components/erp";
import { breadcrumbForTab, sectionForTab, tabForPath } from "@/lib/nav-config";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";

export function Header({
  onOpenCommandPalette,
}: {
  onOpenCommandPalette: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const activeTab = tabForPath(pathname ?? "/dashboard");
  const section = sectionForTab(activeTab);
  const { role, can } = useAuth();
  const hasMailbox = role === "HR Payroll User" && can("own:mail");
  const [unread, setUnread] = useState(0);

  const loadUnread = useCallback(async () => {
    if (!hasMailbox) return;
    try {
      const count = await api.get<number>("/me/mail/unread-count");
      setUnread(count);
    } catch {
      // Non-fatal: the bell just shows no badge until the next poll.
    }
  }, [hasMailbox]);

  useEffect(() => {
    (async () => {
      await loadUnread();
    })();
    if (!hasMailbox) return;
    const interval = setInterval(loadUnread, 30000);
    return () => clearInterval(interval);
  }, [loadUnread, hasMailbox]);

  return (
    <header className="fixed left-sidebar-w right-0 top-0 z-30 flex h-header-h items-center justify-between gap-4 border-b border-pp-border-light bg-card px-6">
      <Breadcrumb
        items={[
          { label: "PeoplePay360", href: "/dashboard" },
          ...(section ? [{ label: section }] : []),
          { label: breadcrumbForTab(activeTab) },
        ]}
      />

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="relative hidden md:block"
          aria-label="Search"
        >
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            readOnly
            placeholder="Search…"
            className="h-8 w-64 cursor-pointer pl-8 text-[13px]"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-pp-border bg-[#F8FAFC] px-1 text-[11px] text-pp-text-muted">
            ⌘K
          </kbd>
        </button>

        {hasMailbox && (
          <Button
            variant="ghost"
            size="icon"
            className="relative h-8 w-8"
            aria-label="Inbox"
            onClick={() => router.push("/my-mail")}
          >
            <Bell className="h-4 w-4 text-pp-text-secondary" />
            {unread > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-pp-error px-0.5 text-[9px] font-semibold text-white">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </Button>
        )}
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Help">
          <HelpCircle className="h-4 w-4 text-pp-text-secondary" />
        </Button>
      </div>
    </header>
  );
}
