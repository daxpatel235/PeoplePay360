"use client";

import { useRouter } from "next/navigation";
import { SalaryStructuresView } from "@/components/views/SalaryStructuresView";
import { pathForTab } from "@/lib/nav-config";

export default function SalaryStructuresPage() {
  const router = useRouter();
  return <SalaryStructuresView onSelectTab={(tab) => router.push(pathForTab(tab))} />;
}
