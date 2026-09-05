import {
  LayoutGrid,
  Users,
  FileText,
  Clock,
  CalendarClock,
  CalendarDays,
  Network,
  Calculator,
  PlayCircle,
  Receipt,
  Banknote,
  TrendingUp,
  Settings,
  LucideIcon,
} from "lucide-react";
import { Permission } from "@/lib/permissions";

export type NavItemKey =
  | "dashboard"
  | "employees"
  | "contracts"
  | "working-schedules"
  | "attendance"
  | "time-off"
  | "salary-structures"
  | "salary-rules"
  | "payruns"
  | "payslips"
  | "payments"
  | "reports"
  | "settings";

export interface NavItem {
  key: NavItemKey;
  label: string;
  icon: LucideIcon;
  permission: Permission;
  breadcrumb: string;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [
      { key: "dashboard", label: "Dashboard", icon: LayoutGrid, permission: "employee:view", breadcrumb: "Payroll Dashboard" },
    ],
  },
  {
    title: "People",
    items: [
      { key: "employees", label: "Employees", icon: Users, permission: "employee:view", breadcrumb: "Employee Directory" },
      { key: "contracts", label: "Contracts", icon: FileText, permission: "contract:view", breadcrumb: "Employment Contracts" },
      { key: "working-schedules", label: "Working Schedules", icon: CalendarClock, permission: "schedule:view", breadcrumb: "Working Schedules" },
    ],
  },
  {
    title: "Workforce",
    items: [
      { key: "attendance", label: "Attendance", icon: Clock, permission: "attendance:view", breadcrumb: "Attendance Tracking" },
      { key: "time-off", label: "Time Off", icon: CalendarDays, permission: "timeoff:view", breadcrumb: "Time Off & Leave" },
    ],
  },
  {
    title: "Payroll",
    items: [
      { key: "salary-structures", label: "Salary Structures", icon: Network, permission: "salary:view", breadcrumb: "Salary Structures" },
      { key: "salary-rules", label: "Salary Rules", icon: Calculator, permission: "salary:view", breadcrumb: "Salary Rules & Formulas" },
      { key: "payruns", label: "Payruns", icon: PlayCircle, permission: "payrun:view", breadcrumb: "Payrun Batches" },
      { key: "payslips", label: "Payslips", icon: Receipt, permission: "payslip:view", breadcrumb: "Payslips" },
      { key: "payments", label: "Payments", icon: Banknote, permission: "payment:view", breadcrumb: "Payments" },
    ],
  },
  {
    title: "Analytics",
    items: [
      { key: "reports", label: "Reports", icon: TrendingUp, permission: "reports:view", breadcrumb: "Reports & Analytics" },
    ],
  },
  {
    title: "System",
    items: [
      { key: "settings", label: "Settings", icon: Settings, permission: "employee:view", breadcrumb: "Settings" },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);

export function pathForTab(tab: NavItemKey): string {
  return `/${tab}`;
}

export function tabForPath(path: string): NavItemKey {
  const clean = path.split("/").filter(Boolean)[0] ?? "dashboard";
  const match = ALL_NAV_ITEMS.find((item) => item.key === clean);
  return (match?.key ?? "dashboard") as NavItemKey;
}

export function breadcrumbForTab(tab: NavItemKey): string {
  return ALL_NAV_ITEMS.find((i) => i.key === tab)?.breadcrumb ?? "PeoplePay360";
}
