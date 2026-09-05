"use client";

import { useRouter } from "next/navigation";
import { ContractsView } from "@/components/views/ContractsView";
import { pathForTab } from "@/lib/nav-config";

export default function ContractsPage() {
  const router = useRouter();
  return <ContractsView onSelectTab={(tab) => router.push(pathForTab(tab))} />;
}
