"use client";

import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  Download,
  SlidersHorizontal,
  UserPlus,
  Search,
  RefreshCw,
  Eye,
  Edit2,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Clock,
  ShieldCheck,
  FileText,
  Receipt,
  UserCog,
  Lock,
  X,
  Check,
  Info,
} from "lucide-react";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";
import { Employee, Department, EmployeeStatus } from "@/types";
import { NavItemKey } from "@/components/layout/Sidebar";

const addEmployeeSchema = z.object({
  name: z.string().min(2, "Full legal name is required"),
  department: z.enum(["Engineering", "Product", "Sales", "Finance", "HR", "Operations"]),
  employmentType: z.string().min(1, "Employment type is required"),
  email: z.string().email("Valid work email is required"),
  role: z.string().min(2, "Job designation is required"),
  startDate: z.string().min(1, "Start date is required"),
  ctcAnnual: z.number().min(100000, "Base CTC must be at least ₹1,00,000"),
});

type AddEmployeeFormValues = z.infer<typeof addEmployeeSchema>;

interface EmployeesViewProps {
  onSelectTab: (tab: NavItemKey) => void;
  isAddDrawerOpen: boolean;
  onCloseAddDrawer: () => void;
  onOpenAddDrawer: () => void;
  onViewPayslipForEmployee?: (employee: Employee) => void;
}

export function EmployeesView({
  onSelectTab,
  isAddDrawerOpen,
  onCloseAddDrawer,
  onOpenAddDrawer,
  onViewPayslipForEmployee,
}: EmployeesViewProps) {
  const [employees, setEmployees] = useState<Employee[]>(INITIAL_EMPLOYEES);
  const [selectedEmpId, setSelectedEmpId] = useState<string>("EMP-00128");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDept, setSelectedDept] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedRows, setSelectedRows] = useState<Record<string, boolean>>({ "EMP-00128": true });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AddEmployeeFormValues>({
    resolver: zodResolver(addEmployeeSchema),
    defaultValues: {
      name: "",
      email: "",
      role: "",
      department: "Engineering",
      employmentType: "Full-Time Contract",
      startDate: "2026-10-01",
      ctcAnnual: 1800000,
    },
  });

  const onAddSubmit = (values: AddEmployeeFormValues) => {
    const newId = `EMP-00${128 + employees.length + 1}`;
    const newEmp: Employee = {
      id: newId,
      name: values.name,
      role: values.role,
      department: values.department as Department,
      email: values.email,
      phone: "+91 98200 00000",
      status: "Active",
      joiningDate: new Date(values.startDate).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      contract: `Active - ${values.employmentType}`,
      pan: "AAACP9999Z",
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
      attendanceRate: 100,
      attendanceDays: { present: 0, paidLeave: 0, unexcused: 0 },
      baseWage: Math.round(values.ctcAnnual / 36),
      ctcAnnual: values.ctcAnnual,
      bankAccount: "HDFC-0009988776",
      ifsc: "HDFC0001245",
    };

    setEmployees([newEmp, ...employees]);
    setSelectedEmpId(newEmp.id);
    reset();
    onCloseAddDrawer();
  };

  // Filtered employees
  const filteredEmployees = employees.filter((emp) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesQuery =
      !q ||
      emp.name.toLowerCase().includes(q) ||
      emp.id.toLowerCase().includes(q) ||
      emp.email.toLowerCase().includes(q) ||
      emp.role.toLowerCase().includes(q);

    const matchesDept = selectedDept === "all" || emp.department === selectedDept;
    const matchesStatus = selectedStatus === "all" || emp.status === selectedStatus;

    return matchesQuery && matchesDept && matchesStatus;
  });

  const selectedEmployee =
    employees.find((e) => e.id === selectedEmpId) || employees[0] || INITIAL_EMPLOYEES[0];

  const handleExportCSV = () => {
    const headers = ["ID", "Name", "Department", "Role", "Email", "Status", "Contract", "CTC Annual"];
    const rows = filteredEmployees.map((e) => [
      e.id,
      `"${e.name}"`,
      e.department,
      `"${e.role}"`,
      e.email,
      e.status,
      `"${e.contract}"`,
      e.ctcAnnual,
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `peoplepay360_employees_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleSelectAll = (checked: boolean) => {
    const updated: Record<string, boolean> = {};
    if (checked) {
      filteredEmployees.forEach((e) => {
        updated[e.id] = true;
      });
    }
    setSelectedRows(updated);
  };

  return (
    <div className="flex flex-col w-full animate-in fade-in duration-200">
      <div className="p-2xl space-y-2xl">
        {/* Top Command & Action Bar Header */}
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-lg">
          <div className="space-y-xs">
            <div className="flex items-center gap-xs text-caption font-caption text-primary tracking-wider uppercase font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              <span>Workforce Management // Roster Index</span>
            </div>
            <h1 className="text-headline-lg font-headline-lg text-on-surface tracking-tight font-bold">
              Employees
            </h1>
            <p className="text-body-md font-body-md text-on-surface-variant max-w-2xl">
              Manage organizational workforce, employment contracts, and departmental assignments across active operational entities.
            </p>
          </div>

          {/* Actions Strip */}
          <div className="flex flex-wrap items-center gap-sm">
            <button
              type="button"
              onClick={handleExportCSV}
              className="h-row-h-dense px-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-label-md font-label-md flex items-center gap-xs transition-colors shadow-sm"
            >
              <Download className="w-4 h-4 text-on-surface-variant" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => alert("Preferences saved: High-density compact view active.")}
              className="h-row-h-dense px-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-label-md font-label-md flex items-center gap-xs transition-colors shadow-sm"
            >
              <SlidersHorizontal className="w-4 h-4 text-on-surface-variant" />
              <span>View Preferences</span>
            </button>
            <button
              type="button"
              onClick={onOpenAddDrawer}
              className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-label-md flex items-center gap-xs transition-colors shadow-md font-bold"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Add Employee</span>
            </button>
          </div>
        </div>

        {/* Telemetry Metric Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter">
          {/* Metric 1: Total Headcount */}
          <div className="bg-surface-container-low p-lg flex flex-col justify-between relative overflow-hidden shadow-sm border border-outline-variant/30">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                  Total Headcount
                </div>
                <div className="mt-xs text-headline-lg font-headline-lg text-on-surface font-bold tracking-tight">
                  {118 + employees.length - INITIAL_EMPLOYEES.length}
                </div>
              </div>
              <div className="px-xs py-0.5 bg-secondary-container/20 text-secondary text-caption font-caption uppercase font-mono-tabular">
                FT: {108 + employees.length - INITIAL_EMPLOYEES.length} / CON: 10
              </div>
            </div>
            <div className="mt-md pt-sm flex items-center justify-between">
              <span className="text-caption font-caption text-on-surface-variant">
                Full capacity target 140
              </span>
              <span className="text-caption font-caption text-tertiary flex items-center gap-0.5 font-bold">
                <TrendingUp className="w-3.5 h-3.5" /> +3.4% MoM
              </span>
            </div>
            <svg className="w-full h-4 mt-2 text-primary" preserveAspectRatio="none" viewBox="0 0 100 16">
              <polyline fill="none" points="0,12 15,10 30,13 45,8 60,9 75,4 90,6 100,2" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>

          {/* Metric 2: Active Today */}
          <div className="bg-surface-container-low p-lg flex flex-col justify-between relative overflow-hidden shadow-sm border border-outline-variant/30">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                  Active Today
                </div>
                <div className="mt-xs text-headline-lg font-headline-lg text-on-surface font-bold tracking-tight">
                  116
                </div>
              </div>
              <div className="px-xs py-0.5 bg-tertiary-container/30 text-tertiary text-caption font-caption uppercase font-mono-tabular font-bold">
                90.6% Nominal
              </div>
            </div>
            <div className="mt-md pt-sm flex items-center justify-between">
              <span className="text-caption font-caption text-on-surface-variant">
                Biometric clock-ins verified
              </span>
              <span className="text-caption font-caption text-on-surface-variant font-mono-tabular">
                09:42 IST
              </span>
            </div>
            <svg className="w-full h-4 mt-2 text-tertiary" preserveAspectRatio="none" viewBox="0 0 100 16">
              <polyline fill="none" points="0,8 15,6 30,11 45,7 60,8 75,5 90,3 100,4" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>

          {/* Metric 3: On Leave */}
          <div className="bg-surface-container-low p-lg flex flex-col justify-between relative overflow-hidden shadow-sm border border-outline-variant/30">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                  On Leave
                </div>
                <div className="mt-xs text-headline-lg font-headline-lg text-on-surface font-bold tracking-tight">
                  07
                </div>
              </div>
              <div className="px-xs py-0.5 bg-surface-container text-on-surface-variant text-caption font-caption uppercase font-mono-tabular">
                5 PTO / 2 SICK
              </div>
            </div>
            <div className="mt-md pt-sm flex items-center justify-between">
              <span className="text-caption font-caption text-on-surface-variant">
                Scheduled return &lt; 48h: 4
              </span>
              <span className="text-caption font-caption text-on-surface-variant font-mono-tabular">
                Approval req: 0
              </span>
            </div>
            <svg className="w-full h-4 mt-2 text-outline" preserveAspectRatio="none" viewBox="0 0 100 16">
              <polyline fill="none" points="0,4 20,4 40,8 60,6 80,10 100,7" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>

          {/* Metric 4: New Hires */}
          <div className="bg-surface-container-low p-lg flex flex-col justify-between relative overflow-hidden shadow-sm border border-outline-variant/30">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                  New Hires (Month)
                </div>
                <div className="mt-xs text-headline-lg font-headline-lg text-on-surface font-bold tracking-tight">
                  08
                </div>
              </div>
              <div className="px-xs py-0.5 bg-primary-container/20 text-primary text-caption font-caption uppercase font-mono-tabular font-bold">
                Cohort Q2-M3
              </div>
            </div>
            <div className="mt-md pt-sm flex items-center justify-between">
              <span className="text-caption font-caption text-on-surface-variant">
                Contracts sealed &amp; verified
              </span>
              <span className="text-caption font-caption text-primary flex items-center gap-0.5 font-bold">
                <ShieldCheck className="w-3.5 h-3.5" /> 100%
              </span>
            </div>
            <svg className="w-full h-4 mt-2 text-primary-container" preserveAspectRatio="none" viewBox="0 0 100 16">
              <polyline fill="none" points="0,14 18,12 36,10 54,8 72,5 90,3 100,2" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>
        </div>

        {/* Filter Ribbon & Global Ledger Controls */}
        <div className="bg-surface-container-low p-md flex flex-col md:flex-row items-stretch md:items-center justify-between gap-md shadow-sm border border-outline-variant/30">
          <div className="flex flex-wrap items-center gap-sm flex-1">
            {/* Search Input */}
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 absolute left-sm top-1/2 -translate-y-1/2 text-outline pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by employee name, ID, or work email..."
                className="h-row-h-dense w-full bg-surface-container pl-8 pr-sm text-body-md font-body-md text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container-high transition-colors"
              />
            </div>

            {/* Department Dropdown */}
            <div className="relative">
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="h-row-h-dense bg-surface-container text-on-surface text-body-md font-body-md pl-sm pr-8 cursor-pointer focus:outline-none focus:bg-surface-container-high transition-colors appearance-none"
              >
                <option value="all">Department: All Units</option>
                <option value="Engineering">Engineering</option>
                <option value="Product">Product</option>
                <option value="Sales">Sales</option>
                <option value="HR">HR</option>
                <option value="Finance">Finance</option>
                <option value="Operations">Operations</option>
              </select>
            </div>

            {/* Status Filter */}
            <div className="relative">
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="h-row-h-dense bg-surface-container text-on-surface text-body-md font-body-md pl-sm pr-8 cursor-pointer focus:outline-none focus:bg-surface-container-high transition-colors appearance-none"
              >
                <option value="all">Status: All Statuses</option>
                <option value="Active">Active</option>
                <option value="On Leave">On Leave</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Quick Ledger Meta */}
          <div className="flex items-center gap-sm justify-end">
            <div className="text-caption font-caption text-outline">
              RECORD COUNT:{" "}
              <span className="text-on-surface font-mono-tabular font-bold">
                {filteredEmployees.length}
              </span>{" "}
              / 128
            </div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedDept("all");
                setSelectedStatus("all");
              }}
              className="h-row-h-dense px-sm bg-surface-container text-on-surface-variant hover:text-on-surface text-label-md font-label-md transition-colors"
              title="Reset Filters"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Workspace: Split Pane with Ledger & Quick Detail Inspector */}
        <div className="flex flex-col lg:flex-row gap-gutter items-start">
          {/* Left / Primary: Data Table Card */}
          <div className="w-full lg:flex-1 bg-surface-container-low overflow-hidden shadow-sm border border-outline-variant/30">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-surface-container-lowest h-row-h-dense select-none">
                    <th className="w-10 px-sm text-center">
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-primary-container bg-surface-container cursor-pointer"
                        onChange={(e) => handleSelectAll(e.target.checked)}
                      />
                    </th>
                    <th className="px-sm text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Employee
                    </th>
                    <th className="px-sm text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      ID
                    </th>
                    <th className="px-sm text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Department
                    </th>
                    <th className="px-sm text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Job Position
                    </th>
                    <th className="px-sm text-caption font-caption text-outline uppercase tracking-wider font-semibold hidden xl:table-cell">
                      Work Email
                    </th>
                    <th className="px-sm text-caption font-caption text-outline uppercase tracking-wider font-semibold hidden 2xl:table-cell">
                      Linked Contract
                    </th>
                    <th className="px-sm text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Status
                    </th>
                    <th className="px-sm text-caption font-caption text-outline uppercase tracking-wider font-semibold hidden md:table-cell">
                      Joining Date
                    </th>
                    <th className="px-sm text-right text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y-0">
                  {filteredEmployees.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((emp) => {
                    const isSelected = emp.id === selectedEmpId;
                    return (
                      <tr
                        key={emp.id}
                        onClick={() => setSelectedEmpId(emp.id)}
                        className={`h-row-h-default transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-surface-container-high/70"
                            : "bg-surface-container-low hover:bg-surface-container-high"
                        }`}
                      >
                        <td
                          className="px-sm text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={!!selectedRows[emp.id]}
                            onChange={(e) =>
                              setSelectedRows({ ...selectedRows, [emp.id]: e.target.checked })
                            }
                            className="w-4 h-4 accent-primary-container cursor-pointer"
                          />
                        </td>
                        <td className="px-sm py-xs">
                          <div className="flex items-center gap-sm">
                            <img
                              src={emp.avatar}
                              alt={emp.name}
                              className="w-7 h-7 object-cover grayscale contrast-125 shrink-0"
                            />
                            <div className="min-w-0">
                              <div
                                className={`text-body-md-strong font-body-md-strong flex items-center gap-1 ${
                                  isSelected ? "text-primary" : "text-on-surface"
                                }`}
                              >
                                <span>{emp.name}</span>
                                {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block" />}
                              </div>
                              <div className="text-caption font-caption text-on-surface-variant truncate xl:hidden">
                                {emp.email}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-sm text-caption font-mono-tabular text-on-surface-variant font-medium">
                          {emp.id}
                        </td>
                        <td className="px-sm">
                          <span className="px-xs py-0.5 bg-surface-container text-caption font-caption text-on-surface uppercase font-mono-tabular">
                            {emp.department}
                          </span>
                        </td>
                        <td className="px-sm text-body-md font-body-md text-on-surface truncate max-w-[160px]">
                          {emp.role}
                        </td>
                        <td className="px-sm text-body-md font-mono-tabular text-on-surface-variant hidden xl:table-cell truncate">
                          {emp.email}
                        </td>
                        <td className="px-sm text-caption font-caption text-on-surface-variant hidden 2xl:table-cell">
                          <span className="text-tertiary font-mono-tabular">Active</span> // {emp.contract}
                        </td>
                        <td className="px-sm">
                          <span
                            className={`px-xs py-0.5 text-caption font-caption uppercase tracking-wider font-semibold ${
                              emp.status === "Active"
                                ? "bg-tertiary-container/30 text-tertiary"
                                : emp.status === "On Leave"
                                ? "bg-secondary-container/30 text-secondary"
                                : "bg-surface-container-highest text-on-surface-variant"
                            }`}
                          >
                            {emp.status}
                          </span>
                        </td>
                        <td className="px-sm text-caption font-mono-tabular text-on-surface-variant hidden md:table-cell">
                          {emp.joiningDate}
                        </td>
                        <td className="px-sm text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedEmpId(emp.id);
                                if (onViewPayslipForEmployee) onViewPayslipForEmployee(emp);
                              }}
                              className="w-7 h-7 flex items-center justify-center text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors"
                              title="View Salary Slip"
                            >
                              <Receipt className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedEmpId(emp.id)}
                              className="w-7 h-7 flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                              title="Inspector Preview"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => alert(`Edit profile permissions for ${emp.name}`)}
                              className="w-7 h-7 flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                              title="Edit"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Ledger Pagination & Row Count Footer */}
            <div className="p-sm bg-surface-container-lowest flex flex-col sm:flex-row items-center justify-between gap-sm select-none border-t border-outline-variant/30">
              <div className="flex items-center gap-md">
                <span className="text-caption font-caption text-on-surface-variant">
                  Showing{" "}
                  <span className="text-on-surface font-mono-tabular font-semibold">
                    {(currentPage - 1) * pageSize + 1}-
                    {Math.min(currentPage * pageSize, filteredEmployees.length)}
                  </span>{" "}
                  of{" "}
                  <span className="text-on-surface font-mono-tabular font-semibold">
                    {filteredEmployees.length}
                  </span>{" "}
                  employees
                </span>
                <div className="h-3 w-px bg-outline-variant/30 hidden sm:block" />
                <div className="flex items-center gap-xs text-caption font-caption text-outline">
                  <span>Rows:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="bg-surface-container text-on-surface text-caption font-caption px-1 py-0.5 focus:outline-none"
                  >
                    <option value="10">10</option>
                    <option value="25">25</option>
                    <option value="50">50</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-xs">
                <span className="text-caption font-caption text-outline mr-sm font-mono-tabular">
                  Page {currentPage} of {Math.max(1, Math.ceil(filteredEmployees.length / pageSize))}
                </span>
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-7 w-7 flex items-center justify-center bg-surface-container text-on-surface-variant disabled:opacity-40 disabled:cursor-not-allowed hover:text-on-surface"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  className="h-7 w-7 flex items-center justify-center bg-primary-container text-on-primary-container text-caption font-mono-tabular font-bold"
                >
                  {currentPage}
                </button>
                <button
                  type="button"
                  disabled={currentPage >= Math.ceil(filteredEmployees.length / pageSize)}
                  onClick={() =>
                    setCurrentPage((p) =>
                      Math.min(Math.ceil(filteredEmployees.length / pageSize), p + 1)
                    )
                  }
                  className="h-7 w-7 flex items-center justify-center bg-surface-container text-on-surface-variant disabled:opacity-40 disabled:cursor-not-allowed hover:text-on-surface"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Right / Secondary: Live Telemetry Inspector Drawer */}
          <div className="w-full lg:w-96 bg-surface-container-low p-lg flex flex-col gap-lg shadow-sm shrink-0 border border-outline-variant/30">
            {/* Inspector Masthead */}
            <div className="flex items-start justify-between">
              <div className="space-y-xs">
                <span className="px-xs py-0.5 bg-primary-container/20 text-primary text-caption font-mono-tabular uppercase tracking-wider font-semibold">
                  [TELEMETRY // RECORD]
                </span>
                <div className="text-label-md font-label-md text-outline uppercase tracking-wider">
                  Employee Overview
                </div>
              </div>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-tertiary" />
                <span className="text-caption font-caption text-tertiary uppercase font-bold">
                  LIVE SYNC
                </span>
              </div>
            </div>

            {/* Employee Quick Profile Block */}
            <div className="bg-surface-container p-md flex items-center gap-md relative overflow-hidden">
              <img
                src={selectedEmployee.avatar}
                alt={selectedEmployee.name}
                className="w-14 h-14 object-cover grayscale contrast-125 shrink-0 ring-1 ring-outline-variant"
              />
              <div className="min-w-0 flex-1">
                <div className="text-headline-sm font-headline-sm text-on-surface font-bold truncate">
                  {selectedEmployee.name}
                </div>
                <div className="text-caption font-caption text-on-surface-variant truncate">
                  {selectedEmployee.role}
                </div>
                <div className="flex items-center gap-xs mt-1">
                  <span className="text-caption font-mono-tabular text-primary font-bold">
                    {selectedEmployee.id}
                  </span>
                  <span className="text-outline text-[10px]">•</span>
                  <span className="text-caption font-caption text-secondary uppercase">
                    {selectedEmployee.department}
                  </span>
                </div>
              </div>
            </div>

            {/* Telemetry Attributes Grid */}
            <div className="space-y-xs">
              <div className="flex items-center justify-between p-xs bg-surface-container-lowest">
                <span className="text-caption font-caption text-outline uppercase">
                  Work Email
                </span>
                <span className="text-caption font-mono-tabular text-on-surface truncate max-w-[180px]">
                  {selectedEmployee.email}
                </span>
              </div>
              <div className="flex items-center justify-between p-xs bg-surface-container-lowest">
                <span className="text-caption font-caption text-outline uppercase">
                  Direct Phone
                </span>
                <span className="text-caption font-mono-tabular text-on-surface">
                  {selectedEmployee.phone}
                </span>
              </div>
              <div className="flex items-center justify-between p-xs bg-surface-container-lowest">
                <span className="text-caption font-caption text-outline uppercase">
                  Joining Date
                </span>
                <span className="text-caption font-mono-tabular text-on-surface">
                  {selectedEmployee.joiningDate}
                </span>
              </div>
              <div className="flex items-center justify-between p-xs bg-surface-container-lowest">
                <span className="text-caption font-caption text-outline uppercase">
                  Contract Type
                </span>
                <span className="text-caption font-caption text-tertiary">
                  {selectedEmployee.contract}
                </span>
              </div>
              <div className="flex items-center justify-between p-xs bg-surface-container-lowest">
                <span className="text-caption font-caption text-outline uppercase">
                  Tax ID / PAN
                </span>
                <span className="text-caption font-mono-tabular text-on-surface font-semibold">
                  {selectedEmployee.pan}
                </span>
              </div>
            </div>

            {/* Month Performance / Attendance Metric in Drawer */}
            <div className="bg-surface-container p-md space-y-sm">
              <div className="flex items-center justify-between">
                <span className="text-caption font-caption text-outline uppercase">
                  March Attendance
                </span>
                <span className="text-caption font-mono-tabular text-tertiary font-bold">
                  {selectedEmployee.attendanceRate}% ({selectedEmployee.attendanceDays.present}/22 Days)
                </span>
              </div>
              <div className="w-full bg-surface-container-lowest h-2 overflow-hidden flex">
                <div
                  className="bg-tertiary h-full"
                  style={{ width: `${selectedEmployee.attendanceRate}%` }}
                />
                <div
                  className="bg-secondary-container h-full"
                  style={{ width: `${100 - selectedEmployee.attendanceRate}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono-tabular text-outline">
                <span>{selectedEmployee.attendanceDays.present} Present</span>
                <span>{selectedEmployee.attendanceDays.paidLeave} Paid Leave</span>
                <span>{selectedEmployee.attendanceDays.unexcused} Unexcused</span>
              </div>
            </div>

            {/* Rapid Access Links Strip */}
            <div className="space-y-xs pt-xs">
              <div className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                Operational Links
              </div>
              <div className="grid grid-cols-1 gap-xs">
                <button
                  type="button"
                  onClick={() => onSelectTab("contracts")}
                  className="h-row-h-dense px-md bg-surface-container hover:bg-surface-container-high text-on-surface text-caption font-caption flex items-center justify-between transition-colors text-left"
                >
                  <span className="flex items-center gap-xs">
                    <FileText className="w-4 h-4 text-primary" />
                    <span>View Employment Contract</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-outline" />
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTab("attendance")}
                  className="h-row-h-dense px-md bg-surface-container hover:bg-surface-container-high text-on-surface text-caption font-caption flex items-center justify-between transition-colors text-left"
                >
                  <span className="flex items-center gap-xs">
                    <Clock className="w-4 h-4 text-secondary" />
                    <span>Attendance Telemetry Card</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-outline" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (onViewPayslipForEmployee) onViewPayslipForEmployee(selectedEmployee);
                    else onSelectTab("payslips");
                  }}
                  className="h-row-h-dense px-md bg-surface-container hover:bg-surface-container-high text-on-surface text-caption font-caption flex items-center justify-between transition-colors text-left"
                >
                  <span className="flex items-center gap-xs">
                    <Receipt className="w-4 h-4 text-tertiary" />
                    <span>Latest Salary Slip (PDF / INR)</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-outline" />
                </button>
              </div>
            </div>

            {/* Drawer Footer Direct Actions */}
            <div className="pt-sm flex items-center gap-xs">
              <button
                type="button"
                onClick={() => alert(`Opening profile editor for ${selectedEmployee.name}`)}
                className="flex-1 h-row-h-dense bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-label-md flex items-center justify-center gap-xs transition-colors shadow-sm font-semibold"
              >
                <UserCog className="w-4 h-4" />
                <span>Edit Profile</span>
              </button>
              <button
                type="button"
                onClick={() => alert(`Access credentials locked for ${selectedEmployee.name}`)}
                className="h-row-h-dense px-sm bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors"
                title="Lock access"
              >
                <Lock className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Slide-Over Side Drawer for "+ Add Employee" */}
      {isAddDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-surface-container-lowest/80 backdrop-blur-sm flex justify-end animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-surface-container-low h-full flex flex-col justify-between p-2xl overflow-y-auto shadow-2xl border-l border-outline-variant">
            <div className="space-y-xl">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-caption font-mono-tabular text-primary uppercase font-bold">
                    [SYS // PROVISION]
                  </div>
                  <h2 className="text-headline-md font-headline-md text-on-surface font-bold">
                    New Personnel Onboarding
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onCloseAddDrawer}
                  className="w-8 h-8 flex items-center justify-center bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Form with React Hook Form + Zod */}
              <form id="add-employee-form" onSubmit={handleSubmit(onAddSubmit)} className="space-y-md">
                <div className="space-y-xs">
                  <label className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                    Full Legal Name
                  </label>
                  <input
                    {...register("name")}
                    type="text"
                    placeholder="e.g. Aditi Sharma"
                    className="h-row-h-dense w-full bg-surface-container text-on-surface px-sm text-body-md font-body-md focus:outline-none focus:bg-surface-container-high border border-outline-variant/40"
                  />
                  {errors.name && (
                    <p className="text-caption text-error font-caption">{errors.name.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-sm">
                  <div className="space-y-xs">
                    <label className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Department
                    </label>
                    <select
                      {...register("department")}
                      className="h-row-h-dense w-full bg-surface-container text-on-surface px-sm text-body-md font-body-md focus:outline-none border border-outline-variant/40"
                    >
                      <option value="Engineering">Engineering</option>
                      <option value="Product">Product</option>
                      <option value="Sales">Sales</option>
                      <option value="Finance">Finance</option>
                      <option value="HR">HR</option>
                      <option value="Operations">Operations</option>
                    </select>
                  </div>

                  <div className="space-y-xs">
                    <label className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Employment Type
                    </label>
                    <select
                      {...register("employmentType")}
                      className="h-row-h-dense w-full bg-surface-container text-on-surface px-sm text-body-md font-body-md focus:outline-none border border-outline-variant/40"
                    >
                      <option value="Full-Time Contract">Full-Time Contract</option>
                      <option value="Fixed-Term Contractor">Fixed-Term Contractor</option>
                      <option value="Executive Permanent">Executive Permanent</option>
                      <option value="Probationary Intern">Probationary Intern</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-xs">
                  <label className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                    Work Email Address
                  </label>
                  <input
                    {...register("email")}
                    type="email"
                    placeholder="name@company.com"
                    className="h-row-h-dense w-full bg-surface-container text-on-surface px-sm text-body-md font-body-md focus:outline-none focus:bg-surface-container-high border border-outline-variant/40"
                  />
                  {errors.email && (
                    <p className="text-caption text-error font-caption">{errors.email.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-sm">
                  <div className="space-y-xs">
                    <label className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Job Designation
                    </label>
                    <input
                      {...register("role")}
                      type="text"
                      placeholder="e.g. Systems Engineer"
                      className="h-row-h-dense w-full bg-surface-container text-on-surface px-sm text-body-md font-body-md focus:outline-none focus:bg-surface-container-high border border-outline-variant/40"
                    />
                    {errors.role && (
                      <p className="text-caption text-error font-caption">{errors.role.message}</p>
                    )}
                  </div>

                  <div className="space-y-xs">
                    <label className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                      Start Date
                    </label>
                    <input
                      {...register("startDate")}
                      type="date"
                      className="h-row-h-dense w-full bg-surface-container text-on-surface px-sm text-body-md font-body-md focus:outline-none border border-outline-variant/40"
                    />
                  </div>
                </div>

                <div className="space-y-xs">
                  <label className="text-caption font-caption text-outline uppercase tracking-wider font-semibold">
                    Compensation Structure Base (INR CTC)
                  </label>
                  <input
                    {...register("ctcAnnual", { valueAsNumber: true })}
                    type="number"
                    step="50000"
                    placeholder="1800000"
                    className="h-row-h-dense w-full bg-surface-container text-on-surface px-sm text-body-md font-body-md focus:outline-none focus:bg-surface-container-high border border-outline-variant/40 font-mono-tabular"
                  />
                  {errors.ctcAnnual && (
                    <p className="text-caption text-error font-caption">{errors.ctcAnnual.message}</p>
                  )}
                </div>

                <div className="p-sm bg-surface-container text-caption font-caption text-on-surface-variant flex items-start gap-xs border border-outline-variant/20">
                  <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <span>
                    Submitting will automatically trigger biometric credentials setup, PF/ESI linkage, and corporate payroll contract issuance.
                  </span>
                </div>
              </form>
            </div>

            <div className="pt-xl flex items-center justify-end gap-sm border-t border-outline-variant/30">
              <button
                type="button"
                onClick={onCloseAddDrawer}
                className="h-row-h-dense px-lg bg-surface-container text-on-surface-variant hover:text-on-surface text-label-md font-label-md transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="add-employee-form"
                className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-label-md flex items-center gap-xs transition-colors shadow-md font-bold"
              >
                <Check className="w-4 h-4" />
                <span>Provision Employee</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
