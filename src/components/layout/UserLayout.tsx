"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { User } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { RoleSidebar } from "./RoleSidebar";
import { RoleHeader } from "./RoleHeader";
import { CommandPalette } from "./CommandPalette";
import { USER_NAV_SECTIONS } from "@/lib/nav/user-nav";

export function UserLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, isLoading, isAuthenticated } = useAuth();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated, router]);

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

  if (isLoading || !isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-pp-text-secondary">
        Loading employee workspace…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <RoleSidebar
        sections={USER_NAV_SECTIONS}
        portalTitle="Employee Self-Service Portal"
        portalBadge="MY WORKSPACE"
        badgeClassName="bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"
        portalIcon={<User className="h-3 w-3" />}
      />
      <div className="pl-sidebar-w">
        <RoleHeader
          roleTitle="Employee Portal"
          onOpenCommandPalette={() => setPaletteOpen(true)}
        />
        <main className="pt-header-h">{children}</main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
