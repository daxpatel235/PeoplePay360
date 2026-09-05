"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { useRouter } from "next/navigation";

interface EmployeeAddDrawerContextValue {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  /** Navigates to /employees (if needed) and opens the drawer — safe to call from any route. */
  openAddDrawer: () => void;
}

const EmployeeAddDrawerContext = createContext<EmployeeAddDrawerContextValue | undefined>(undefined);

/**
 * Shared "add employee" drawer open-state, lifted above the routed pages so
 * the header's global Quick Action button and the command palette can open
 * it (navigating to /employees first if needed) regardless of current route.
 */
export function EmployeeAddDrawerProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const router = useRouter();

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  const openAddDrawer = useCallback(() => {
    router.push("/employees");
    setIsOpen(true);
  }, [router]);

  return (
    <EmployeeAddDrawerContext.Provider value={{ isOpen, open, close, openAddDrawer }}>
      {children}
    </EmployeeAddDrawerContext.Provider>
  );
}

export function useEmployeeAddDrawer() {
  const ctx = useContext(EmployeeAddDrawerContext);
  if (!ctx) throw new Error("useEmployeeAddDrawer must be used within EmployeeAddDrawerProvider");
  return ctx;
}
