"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { normalizeRoleCode, getRoleDashboardUrl } from "@/lib/role-routing";
import { RoleSidebar } from "./RoleSidebar";
import { RoleHeader } from "./RoleHeader";
import { CommandPalette } from "./CommandPalette";
import { ADMIN_NAV_SECTIONS } from "@/lib/nav/admin-nav";
import { EmployeeAddDrawerProvider } from "@/context/EmployeeAddDrawerContext";

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, role, roleCode, isLoading, isAuthenticated } = useAuth();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        router.replace("/login");
        return;
      }
      const code = normalizeRoleCode(roleCode || role);
      if (code !== "ADMIN") {
        router.replace("/forbidden");
      }
    }
  }, [isLoading, isAuthenticated, role, roleCode, router]);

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

  const code = normalizeRoleCode(roleCode || role);
  if (isLoading || !isAuthenticated || code !== "ADMIN") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-pp-text-secondary">
        Verifying administrative authority…
      </div>
    );
  }

  return (
    <EmployeeAddDrawerProvider>
      <div className="min-h-screen bg-background">
        <RoleSidebar
          sections={ADMIN_NAV_SECTIONS}
          portalTitle="Enterprise Administration"
          portalBadge="ADMIN"
          badgeClassName="bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800"
          portalIcon={<Shield className="h-3 w-3" />}
        />
        <div className="pl-sidebar-w">
          <RoleHeader
            roleTitle="Admin Console"
            onOpenCommandPalette={() => setPaletteOpen(true)}
          />
          <main className="pt-header-h">{children}</main>
        </div>
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </div>
    </EmployeeAddDrawerProvider>
  );
}
