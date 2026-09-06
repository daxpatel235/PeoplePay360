import {
  LayoutDashboard,
  Users,
  Network,
  Calculator,
  PlayCircle,
  Receipt,
  Banknote,
  BarChart3,
  Settings,
} from "lucide-react";
import { RoleNavSection } from "./admin-nav";

export const HR_PAYROLL_NAV_SECTIONS: RoleNavSection[] = [
  {
    title: "Overview",
    items: [
      { title: "Payroll Dashboard", href: "/hr-payroll/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    title: "Compensation & Rules",
    items: [
      { title: "Employee Directory", href: "/hr-payroll/employees", icon: Users },
      { title: "Salary Structures", href: "/hr-payroll/salary-structures", icon: Network },
      { title: "Salary Rules & Formulas", href: "/hr-payroll/salary-rules", icon: Calculator },
    ],
  },
  {
    title: "Payroll Execution",
    items: [
      { title: "Payrun Batches", href: "/hr-payroll/payruns", icon: PlayCircle },
      { title: "Payslip Register", href: "/hr-payroll/payslips", icon: Receipt },
      { title: "Disbursements", href: "/hr-payroll/payments", icon: Banknote },
    ],
  },
  {
    // The audit log is Admin-only (AUDIT_READ), so it is deliberately not
    // linked here: advertising it to a Payroll Manager led to a page whose
    // only request 403s, rendering permanently empty.
    title: "Audit & Compliance",
    items: [
      { title: "Payroll Reports & Tax", href: "/hr-payroll/reports", icon: BarChart3 },
    ],
  },
  {
    title: "Settings",
    items: [
      { title: "Payroll Settings", href: "/hr-payroll/settings", icon: Settings },
    ],
  },
];
