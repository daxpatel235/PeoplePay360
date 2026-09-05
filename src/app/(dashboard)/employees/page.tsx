"use client";

import { useRouter } from "next/navigation";
import { EmployeesView } from "@/components/views/EmployeesView";
import { pathForTab } from "@/lib/nav-config";
import { useEmployeeAddDrawer } from "@/context/EmployeeAddDrawerContext";

export default function EmployeesPage() {
  const router = useRouter();
  const { isOpen, open, close } = useEmployeeAddDrawer();

  return (
    <EmployeesView
      onSelectTab={(tab) => router.push(pathForTab(tab))}
      isAddDrawerOpen={isOpen}
      onOpenAddDrawer={open}
      onCloseAddDrawer={close}
      onViewPayslipForEmployee={(employee) => {
        sessionStorage.setItem("peoplepay360.payslip.employeeId", employee.id);
        router.push("/payslips");
      }}
    />
  );
}
