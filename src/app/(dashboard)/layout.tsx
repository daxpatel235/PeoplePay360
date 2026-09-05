"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { useAuth } from "@/context/AuthContext";
import { EmployeeAddDrawerProvider } from "@/context/EmployeeAddDrawerContext";
import { ALL_NAV_ITEMS, homePathForRole, isNavItemVisible, tabForPath } from "@/lib/nav-config";

function Chrome({ children }: { children: React.ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar />
      <div className="pl-sidebar-w">
        <Header onOpenCommandPalette={() => setPaletteOpen(true)} />
        <main className="pt-header-h">{children}</main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

/**
 * Route guard: is the current URL one this user is actually allowed to be
 * on? Mirrors the Sidebar's visibility filter (via isNavItemVisible) so the
 * two can't drift, but here it's enforced, not just used to hide a link -
 * closing the gap where a Payroll User could reach any module (Employees,
 * Payruns, Roles & Access, ...) by typing the URL directly, using
 * back/forward, or a bookmark, even though the sidebar never showed it.
 *
 * Nested routes are covered because tabForPath keys off the first path
 * segment, so "/employees/<id>" is gated exactly like "/employees". A path
 * matching no nav item at all is treated as unknown and sent home rather
 * than rendered: every real page in this group has a nav entry, so an
 * unmatched path is a bad URL, not a public one.
 */
function useRouteGuard(): { allowed: boolean } {
  const pathname = usePathname();
  const router = useRouter();
  const { isLoading, isAuthenticated, can, role } = useAuth();

  // Computed during render, not in the effect: redirecting is asynchronous,
  // so a disallowed page would otherwise mount its view for one commit and
  // fire the very API calls this guard exists to prevent - surfacing as a
  // "Missing required permission(s)" toast before the redirect lands.
  const allowed =
    isLoading || !isAuthenticated
      ? true
      : (() => {
          const key = tabForPath(pathname ?? "");
          const item = ALL_NAV_ITEMS.find((i) => i.key === key);
          return item ? isNavItemVisible(item, can, role) : false;
        })();

  useEffect(() => {
    if (isLoading || !isAuthenticated || allowed) return;
    router.replace(homePathForRole(can, role));
  }, [allowed, isLoading, isAuthenticated, can, role, router]);

  return { allowed };
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace("/login");
  }, [isLoading, isAuthenticated, router]);

  const { allowed } = useRouteGuard();

  // `allowed` is false only while the redirect above is in flight; holding
  // the children back keeps a disallowed view from ever mounting.
  if (isLoading || !isAuthenticated || !allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center text-[14px] text-pp-text-secondary">
        Loading…
      </div>
    );
  }

  return (
    <EmployeeAddDrawerProvider>
      <Chrome>{children}</Chrome>
    </EmployeeAddDrawerProvider>
  );
}
