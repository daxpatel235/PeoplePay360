import React from "react";
import { HRPayrollLayout } from "@/components/layout/HRPayrollLayout";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <HRPayrollLayout>{children}</HRPayrollLayout>;
}
