"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ALL_NAV_ITEMS, isNavItemVisible, pathForTab } from "@/lib/nav-config";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";
import { useAuth } from "@/context/AuthContext";

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { can, role } = useAuth();
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();

  const modules = ALL_NAV_ITEMS.filter(
    (i) => isNavItemVisible(i, can, role) && (!q || i.label.toLowerCase().includes(q))
  );

  const employees = q
    ? INITIAL_EMPLOYEES.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.id.toLowerCase().includes(q) ||
          e.department.toLowerCase().includes(q)
      ).slice(0, 5)
    : [];

  const go = (href: string) => {
    router.push(href);
    onOpenChange(false);
    setQuery("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 p-0" showCloseButton={false}>
        <DialogHeader className="sr-only">
          <DialogTitle>Search</DialogTitle>
        </DialogHeader>

        <div className="relative border-b border-pp-border-light">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search modules or employees…"
            className="h-11 rounded-none border-0 pl-9 focus-visible:ring-0"
          />
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {modules.length > 0 && (
            <div className="mb-1">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-pp-text-muted">
                Modules
              </div>
              {modules.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    onClick={() => go(pathForTab(item.key))}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-pp-text hover:bg-[#F1F5F9]"
                  >
                    <Icon className="h-4 w-4 text-pp-text-muted" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}

          {employees.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-pp-text-muted">
                Employees
              </div>
              {employees.map((emp) => (
                <button
                  key={emp.id}
                  onClick={() => go("/employees")}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-[#F1F5F9]"
                >
                  <img src={emp.avatar} alt="" className="h-6 w-6 rounded-full object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] text-pp-text">{emp.name}</span>
                    <span className="block truncate text-[12px] text-pp-text-muted">
                      {emp.id} · {emp.department}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {modules.length === 0 && employees.length === 0 && (
            <div className="px-2 py-8 text-center text-[13px] text-pp-text-muted">
              No results for “{query}”
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
