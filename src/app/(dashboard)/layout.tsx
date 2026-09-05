"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { PageTransition } from "@/components/layout/PageTransition";
import { useAuth } from "@/context/AuthContext";
import { EmployeeAddDrawerProvider, useEmployeeAddDrawer } from "@/context/EmployeeAddDrawerContext";

function DashboardChrome({ children }: { children: React.ReactNode }) {
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const { openAddDrawer } = useEmployeeAddDrawer();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div className="min-h-screen w-full bg-surface flex flex-col font-body-md text-on-surface antialiased">
      <Sidebar />

      <div className="pl-sidebar-w flex-1 flex flex-col min-h-screen">
        <Header
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onQuickAction={openAddDrawer}
        />

        <main className="w-full pt-header-h bg-surface min-h-screen">
          <AnimatePresence mode="wait">
            <PageTransition key="page">{children}</PageTransition>
          </AnimatePresence>
        </main>
      </div>

      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onAddEmployee={openAddDrawer}
      />
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-surface text-on-surface-variant text-body-md font-body-md">
        Loading workspace…
      </div>
    );
  }

  return (
    <EmployeeAddDrawerProvider>
      <DashboardChrome>{children}</DashboardChrome>
    </EmployeeAddDrawerProvider>
  );
}
