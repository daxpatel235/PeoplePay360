import React from "react";
import { HRLayout } from "@/components/layout/HRLayout";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <HRLayout>{children}</HRLayout>;
}
