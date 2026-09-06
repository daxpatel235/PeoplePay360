import {
  LayoutDashboard,
  Users,
  Clock,
  CalendarDays,
  CalendarClock,
  FileText,
  UserPlus,
  CheckSquare,
  Building2,
  FileCheck,
  BarChart3,
  Settings,
  LucideIcon,
} from "lucide-react";
import { RoleNavSection } from "./admin-nav";

export const HR_NAV_SECTIONS: RoleNavSection[] = [
  {
    title: "Overview",
    items: [
      { title: "HR Dashboard", href: "/hr/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    title: "Workforce Management",
    items: [
      { title: "Employee Directory", href: "/hr/employees", icon: Users },
      { title: "Attendance Tracking", href: "/hr/attendance", icon: Clock },
      { title: "Leave Approvals", href: "/hr/leave", icon: CalendarDays },
      { title: "Working Schedules", href: "/hr/working-schedules", icon: CalendarClock },
      { title: "Employment Contracts", href: "/hr/contracts", icon: FileText },
    ],
  },
  {
    title: "Talent Acquisition",
    items: [
      { title: "Recruitment Pipeline", href: "/hr/recruitment", icon: UserPlus },
      { title: "Onboarding Checklist", href: "/hr/onboarding", icon: CheckSquare },
    ],
  },
  {
    title: "Organization & Documents",
    items: [
      { title: "Org Structure", href: "/hr/organization", icon: Building2 },
      { title: "Employee Documents", href: "/hr/documents", icon: FileCheck },
    ],
  },
  {
    title: "Analytics & Settings",
    items: [
      { title: "HR Reports", href: "/hr/reports", icon: BarChart3 },
      { title: "HR Settings", href: "/hr/settings", icon: Settings },
    ],
  },
];
