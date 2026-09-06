import {
  LayoutDashboard,
  UserCircle,
  Clock,
  CalendarDays,
  FileText,
  Receipt,
  Wallet,
  Bell,
  Settings,
} from "lucide-react";
import { RoleNavSection } from "./admin-nav";

export const USER_NAV_SECTIONS: RoleNavSection[] = [
  {
    title: "Overview",
    items: [
      { title: "My Dashboard", href: "/user/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    title: "My Workplace",
    items: [
      { title: "My Profile", href: "/user/profile", icon: UserCircle },
      { title: "My Attendance", href: "/user/attendance", icon: Clock },
      { title: "My Time Off & Leaves", href: "/user/leave", icon: CalendarDays },
      { title: "My Documents", href: "/user/documents", icon: FileText },
    ],
  },
  {
    title: "Compensation & Earnings",
    items: [
      { title: "My Payslips", href: "/user/payslips", icon: Receipt },
      { title: "Salary Breakdown", href: "/user/salary", icon: Wallet },
    ],
  },
  {
    title: "System & Communication",
    items: [
      { title: "Notifications", href: "/user/notifications", icon: Bell },
      { title: "Account Settings", href: "/user/settings", icon: Settings },
    ],
  },
];
