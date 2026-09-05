"use client";

import React, { useState } from "react";
import { Sidebar, NavItemKey } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { CommandPalette } from "@/components/layout/CommandPalette";

// Feature Views
import { DashboardView } from "@/components/views/DashboardView";
import { EmployeesView } from "@/components/views/EmployeesView";
import { SalaryStructuresView } from "@/components/views/SalaryStructuresView";
import { PayrunsView } from "@/components/views/PayrunsView";
import { PayslipsView } from "@/components/views/PayslipsView";
import { ContractsView } from "@/components/views/ContractsView";
import { AttendanceView } from "@/components/views/AttendanceView";
import { TimeOffView } from "@/components/views/TimeOffView";
import { SalaryRulesView } from "@/components/views/SalaryRulesView";
import { PaymentsView } from "@/components/views/PaymentsView";
import { ReportsView } from "@/components/views/ReportsView";
import { SettingsView } from "@/components/views/SettingsView";
import { Employee } from "@/types";

export default function Home() {
  const [activeTab, setActiveTab] = useState<NavItemKey>("dashboard");
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isAddDrawerOpen, setIsAddDrawerOpen] = useState(false);
  const [selectedEmployeeForSlip, setSelectedEmployeeForSlip] = useState<Employee | null>(null);

  const handleSelectTab = (tab: NavItemKey) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleViewPayslipForEmployee = (employee: Employee) => {
    setSelectedEmployeeForSlip(employee);
    setActiveTab("payslips");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen w-full bg-surface flex flex-col font-body-md text-on-surface antialiased">
      {/* Fixed Left Navigation Sidebar */}
      <Sidebar activeTab={activeTab} onSelectTab={handleSelectTab} />

      {/* Main Content Area Offset by Sidebar */}
      <div className="pl-sidebar-w flex-1 flex flex-col min-h-screen">
        {/* Fixed Top Telemetry Header */}
        <Header
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onQuickAction={() => setIsAddDrawerOpen(true)}
        />

        {/* Dynamic Route View Surface */}
        <main className="w-full pt-header-h bg-surface min-h-screen">
          {activeTab === "dashboard" && (
            <DashboardView
              onSelectTab={handleSelectTab}
              onOpenAddEmployee={() => setIsAddDrawerOpen(true)}
            />
          )}

          {activeTab === "employees" && (
            <EmployeesView
              onSelectTab={handleSelectTab}
              isAddDrawerOpen={isAddDrawerOpen}
              onCloseAddDrawer={() => setIsAddDrawerOpen(false)}
              onOpenAddDrawer={() => setIsAddDrawerOpen(true)}
              onViewPayslipForEmployee={handleViewPayslipForEmployee}
            />
          )}

          {activeTab === "salary-structures" && (
            <SalaryStructuresView onSelectTab={handleSelectTab} />
          )}

          {activeTab === "payruns" && (
            <PayrunsView onSelectTab={handleSelectTab} />
          )}

          {activeTab === "payslips" && (
            <PayslipsView selectedEmployeeForSlip={selectedEmployeeForSlip} />
          )}

          {activeTab === "contracts" && (
            <ContractsView onSelectTab={handleSelectTab} />
          )}

          {activeTab === "attendance" && <AttendanceView />}

          {activeTab === "time-off" && <TimeOffView />}

          {activeTab === "salary-rules" && <SalaryRulesView />}

          {activeTab === "payments" && <PaymentsView />}

          {activeTab === "reports" && <ReportsView />}

          {activeTab === "settings" && <SettingsView />}
        </main>
      </div>

      {/* Global ⌘K Command Palette */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onSelectTab={handleSelectTab}
        onAddEmployee={() => setIsAddDrawerOpen(true)}
      />
    </div>
  );
}
