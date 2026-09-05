import {
  LayoutDashboard,
  Users,
  FileText,
  CalendarClock,
  Clock,
  CalendarDays,
  PlayCircle,
  Receipt,
  Network,
  Calculator,
  Banknote,
  BarChart3,
  Settings,
  ShieldCheck,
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
  | "payruns"
  | "payslips"
  | "salary-structures"
  | "salary-rules"
  | "payments"
  | "reports"
  | "roles-access"
  | "settings";

export interface NavItem {
  key: NavItemKey;
  label: string;
  icon: LucideIcon;
  permission: Permission;
  breadcrumb: string;
}

export interface NavSection {
  /** null renders the items ungrouped at the top of the sidebar. */
  title: string | null;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: null,
    items: [
      { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "employee:view", breadcrumb: "Dashboard" },
      { key: "employees", label: "Employees", icon: Users, permission: "employee:view", breadcrumb: "Employees" },
      { key: "contracts", label: "Contracts", icon: FileText, permission: "contract:view", breadcrumb: "Contracts" },
      { key: "working-schedules", label: "Working Schedules", icon: CalendarClock, permission: "schedule:view", breadcrumb: "Working Schedules" },
      { key: "attendance", label: "Attendance", icon: Clock, permission: "attendance:view", breadcrumb: "Attendance" },
      { key: "time-off", label: "Time Off", icon: CalendarDays, permission: "timeoff:view", breadcrumb: "Time Off" },
    ],
  },
  {
    title: "Payroll",
    items: [
      { key: "payruns", label: "Payruns", icon: PlayCircle, permission: "payrun:view", breadcrumb: "Payruns" },
      { key: "payslips", label: "Payslips", icon: Receipt, permission: "payslip:view", breadcrumb: "Payslips" },
      { key: "salary-structures", label: "Salary Structures", icon: Network, permission: "salary:view", breadcrumb: "Salary Structures" },
      { key: "salary-rules", label: "Salary Rules", icon: Calculator, permission: "salary:view", breadcrumb: "Salary Rules" },
      { key: "payments", label: "Payments", icon: Banknote, permission: "payment:view", breadcrumb: "Payments" },
    ],
  },
  {
    title: "Reports",
    items: [
      { key: "reports", label: "Reports", icon: BarChart3, permission: "reports:view", breadcrumb: "Reports" },
    ],
  },
  {
    title: "Administration",
    items: [
      { key: "roles-access", label: "Roles & Access", icon: ShieldCheck, permission: "roles:manage", breadcrumb: "Roles & Access" },
      { key: "settings", label: "Settings", icon: Settings, permission: "employee:view", breadcrumb: "Settings" },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);

export function pathForTab(tab: NavItemKey): string {
  return `/${tab}`;
}

export function tabForPath(path: string): NavItemKey {
  const first = path.split("/").filter(Boolean)[0] ?? "dashboard";
  return (ALL_NAV_ITEMS.find((i) => i.key === first)?.key ?? "dashboard") as NavItemKey;
}

export function breadcrumbForTab(tab: NavItemKey): string {
  return ALL_NAV_ITEMS.find((i) => i.key === tab)?.breadcrumb ?? "PeoplePay360";
}

export function sectionForTab(tab: NavItemKey): string | null {
  return NAV_SECTIONS.find((s) => s.items.some((i) => i.key === tab))?.title ?? null;
}
