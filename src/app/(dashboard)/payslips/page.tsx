"use client";

import { useEffect, useState } from "react";
import { PayslipsView } from "@/components/views/PayslipsView";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";
import { Employee } from "@/types";

export default function PayslipsPage() {
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null | undefined>(undefined);

  useEffect(() => {
    const empId = sessionStorage.getItem("peoplepay360.payslip.employeeId");
    if (empId) {
      setSelectedEmployee(INITIAL_EMPLOYEES.find((e) => e.id === empId) ?? null);
      sessionStorage.removeItem("peoplepay360.payslip.employeeId");
    } else {
      setSelectedEmployee(null);
    }
  }, []);

  // Wait for the sessionStorage lookup before mounting, so the "jump from an
  // employee record" flow reliably opens the right payslip modal on first paint.
  if (selectedEmployee === undefined) return null;

  return <PayslipsView selectedEmployeeForSlip={selectedEmployee} />;
}
