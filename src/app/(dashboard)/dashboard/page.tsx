"use client";

import { useRouter } from "next/navigation";
import { DashboardView } from "@/components/views/DashboardView";
import { pathForTab } from "@/lib/nav-config";
import { useEmployeeAddDrawer } from "@/context/EmployeeAddDrawerContext";

export default function DashboardPage() {
  const router = useRouter();
  const { openAddDrawer } = useEmployeeAddDrawer();

  return (
    <DashboardView
      onSelectTab={(tab) => router.push(pathForTab(tab))}
      onOpenAddEmployee={openAddDrawer}
    />
  );
}
