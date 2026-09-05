"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Search, Bell, HelpCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Breadcrumb } from "@/components/erp";
import { breadcrumbForTab, sectionForTab, tabForPath } from "@/lib/nav-config";

export function Header({
  onOpenCommandPalette,
}: {
  onOpenCommandPalette: () => void;
}) {
  const pathname = usePathname();
  const activeTab = tabForPath(pathname ?? "/dashboard");
  const section = sectionForTab(activeTab);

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
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-pp-border bg-[#FAFAFA] px-1 text-[11px] text-pp-text-muted">
            ⌘K
          </kbd>
        </button>

        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Notifications">
          <Bell className="h-4 w-4 text-pp-text-secondary" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Help">
          <HelpCircle className="h-4 w-4 text-pp-text-secondary" />
        </Button>
      </div>
    </header>
  );
}
