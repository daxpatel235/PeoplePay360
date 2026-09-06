"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { normalizeRoleCode } from "@/lib/role-routing";
import { RoleSidebar } from "./RoleSidebar";
import { RoleHeader } from "./RoleHeader";
import { CommandPalette } from "./CommandPalette";
import { HR_PAYROLL_NAV_SECTIONS } from "@/lib/nav/hr-payroll-nav";
import { EmployeeAddDrawerProvider } from "@/context/EmployeeAddDrawerContext";

export function HRPayrollLayout({ children }: { children: React.ReactNode }) {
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
      if (code !== "HR_PAYROLL_MANAGER" && code !== "ADMIN") {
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
  if (isLoading || !isAuthenticated || (code !== "HR_PAYROLL_MANAGER" && code !== "ADMIN")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-pp-text-secondary">
        Verifying payroll management authority…
      </div>
    );
  }

  return (
    <EmployeeAddDrawerProvider>
      <div className="min-h-screen bg-background">
        <RoleSidebar
          sections={HR_PAYROLL_NAV_SECTIONS}
          portalTitle="Compensation & Tax Processing"
          portalBadge="PAYROLL"
          badgeClassName="bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800"
          portalIcon={<CreditCard className="h-3 w-3" />}
        />
        <div className="pl-sidebar-w">
          <RoleHeader
            roleTitle="Payroll Hub"
            onOpenCommandPalette={() => setPaletteOpen(true)}
          />
          <main className="pt-header-h">{children}</main>
        </div>
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </div>
    </EmployeeAddDrawerProvider>
  );
}
