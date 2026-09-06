import {
  LayoutDashboard,
  Building2,
  Briefcase,
  MapPin,
  Users,
  CalendarClock,
  FileText,
  FileSpreadsheet,
  Clock,
  CalendarDays,
  UserPlus,
  CheckSquare,
  PlayCircle,
  Receipt,
  Network,
  Calculator,
  BarChart3,
  Settings,
  LucideIcon,
} from "lucide-react";

export interface RoleNavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
}

export interface RoleNavSection {
  title: string | null;
  items: RoleNavItem[];
}

export const ADMIN_NAV_SECTIONS: RoleNavSection[] = [
  {
    title: "Overview",
    items: [
      { title: "Admin Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    title: "Organization",
    items: [
      { title: "Departments", href: "/admin/organization/departments", icon: Building2 },
      { title: "Designations", href: "/admin/organization/designations", icon: Briefcase },
      { title: "Locations", href: "/admin/organization/locations", icon: MapPin },
    ],
  },
  {
    title: "People & Work",
    items: [
      { title: "Employees", href: "/admin/people/employees", icon: Users },
      { title: "Working Schedules", href: "/admin/people/working-schedules", icon: CalendarClock },
      { title: "Contracts", href: "/admin/people/contracts", icon: FileText },
    ],
  },
  {
    title: "Access & Governance",
    items: [
      { title: "System Audit Logs", href: "/admin/access/audit", icon: FileSpreadsheet },
    ],
  },
  {
    title: "HR Operations",
    items: [
      { title: "Attendance", href: "/admin/hr/attendance", icon: Clock },
      { title: "Leave Management", href: "/admin/hr/leave", icon: CalendarDays },
      { title: "Recruitment Pipeline", href: "/admin/hr/recruitment", icon: UserPlus },
      { title: "Onboarding Checklist", href: "/admin/hr/onboarding", icon: CheckSquare },
    ],
  },
  {
    title: "Payroll Operations",
    items: [
      { title: "Payrun Cycles", href: "/admin/payroll/payruns", icon: PlayCircle },
      { title: "Generated Payslips", href: "/admin/payroll/payslips", icon: Receipt },
      { title: "Salary Structures", href: "/admin/payroll/salary-structures", icon: Network },
      { title: "Salary Rules", href: "/admin/payroll/salary-rules", icon: Calculator },
    ],
  },
  {
    title: "Analytics & Settings",
    items: [
      { title: "Executive Reports", href: "/admin/reports", icon: BarChart3 },
      { title: "System Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];
