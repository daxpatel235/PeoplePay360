"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UserCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { normalizeRoleCode } from "@/lib/role-routing";
import { RoleSidebar } from "./RoleSidebar";
import { RoleHeader } from "./RoleHeader";
import { CommandPalette } from "./CommandPalette";
import { HR_NAV_SECTIONS } from "@/lib/nav/hr-nav";
import { EmployeeAddDrawerProvider } from "@/context/EmployeeAddDrawerContext";

export function HRLayout({ children }: { children: React.ReactNode }) {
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
      if (code !== "HR_MANAGER" && code !== "ADMIN") {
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
  if (isLoading || !isAuthenticated || (code !== "HR_MANAGER" && code !== "ADMIN")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-pp-text-secondary">
        Verifying HR management authority…
      </div>
    );
  }

  return (
    <EmployeeAddDrawerProvider>
      <div className="min-h-screen bg-background">
        <RoleSidebar
          sections={HR_NAV_SECTIONS}
          portalTitle="People, Talent & Operations"
          portalBadge="HR MANAGER"
          badgeClassName="bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800"
          portalIcon={<UserCheck className="h-3 w-3" />}
        />
        <div className="pl-sidebar-w">
          <RoleHeader
            roleTitle="HR Workplace"
            onOpenCommandPalette={() => setPaletteOpen(true)}
          />
          <main className="pt-header-h">{children}</main>
        </div>
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </div>
    </EmployeeAddDrawerProvider>
  );
}
