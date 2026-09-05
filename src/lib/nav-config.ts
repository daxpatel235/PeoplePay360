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
  UserCircle,
  Wallet,
  Inbox,
  LucideIcon,
} from "lucide-react";
import { Permission } from "@/lib/permissions";
import { Role } from "@/types";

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
  | "settings"
  | "my-profile"
  | "my-payroll"
  | "my-time-off"
  | "my-mail";

export interface NavItem {
  key: NavItemKey;
  label: string;
  icon: LucideIcon;
  permission: Permission;
  breadcrumb: string;
  /**
   * When set, this item shows only for these roles - on top of the
   * permission check, not instead of it. Used for role-specific screens
   * ("My Workspace") that a permission alone can't express, since HR
   * Manager and HR Payroll Manager also hold the same own:* baseline
   * permissions that gate these items.
   */
  roleOnly?: Role[];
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
      // Gated on what the page actually calls (/analytics/dashboard ->
      // dashboard:read), not on employee:read. Gating it on the wrong
      // permission let a user reach a page whose every request 403s.
      { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard:view", breadcrumb: "Dashboard" },
      { key: "employees", label: "Employees", icon: Users, permission: "employee:view", breadcrumb: "Employees" },
      { key: "contracts", label: "Contracts", icon: FileText, permission: "contract:view", breadcrumb: "Contracts" },
      { key: "working-schedules", label: "Working Schedules", icon: CalendarClock, permission: "schedule:view", breadcrumb: "Working Schedules" },
      { key: "attendance", label: "Attendance", icon: Clock, permission: "attendance:view", breadcrumb: "Attendance" },
      // This screen is the approval queue: its primary call is
      // /time-off/pending, which requires timeoff:approve. Gating it on the
      // weaker timeoff:read advertised the page to users whose very first
      // request 403s - which is exactly what happens when an HR Manager
      // revokes timeoff:approve from a manager in Roles & Access.
      { key: "time-off", label: "Time Off", icon: CalendarDays, permission: "timeoff:approve", breadcrumb: "Time Off" },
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
    title: "My Workspace",
    items: [
      { key: "my-profile", label: "My Profile", icon: UserCircle, permission: "own:profile", breadcrumb: "My Profile", roleOnly: ["HR Payroll User"] },
      { key: "my-payroll", label: "My Payroll", icon: Wallet, permission: "own:payslip", breadcrumb: "My Payroll", roleOnly: ["HR Payroll User"] },
      { key: "my-time-off", label: "My Time Off", icon: CalendarDays, permission: "own:timeoff", breadcrumb: "My Time Off", roleOnly: ["HR Payroll User"] },
      { key: "my-mail", label: "Inbox", icon: Inbox, permission: "own:mail", breadcrumb: "Inbox", roleOnly: ["HR Payroll User"] },
    ],
  },
  {
    title: "Administration",
    items: [
      { key: "roles-access", label: "Roles & Access", icon: ShieldCheck, permission: "roles:manage", breadcrumb: "Roles & Access" },
      // Settings reads only the current session (organization name, own role)
      // from /auth/me, which every authenticated user already has.
      { key: "settings", label: "Settings", icon: Settings, permission: "own:profile", breadcrumb: "Settings" },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);

/**
 * Single source of truth for "can this user see/use this nav item" -
 * permission check first, then the roleOnly narrowing on top. Used by the
 * Sidebar and CommandPalette (what's shown) AND by the dashboard layout's
 * route guard (what's actually allowed to render), so the two can never
 * drift apart the way they did when only the Sidebar filtered.
 */
export function isNavItemVisible(
  item: NavItem,
  can: (permission: Permission) => boolean,
  role: Role | null
): boolean {
  return can(item.permission) && (!item.roleOnly || (!!role && item.roleOnly.includes(role)));
}

export function pathForTab(tab: NavItemKey): string {
  return `/${tab}`;
}

/**
 * The nav item a URL belongs to, or null when the path matches none.
 *
 * Returning null rather than defaulting to "dashboard" matters for the route
 * guard: an unknown path must not inherit Dashboard's permission, or a user
 * without it gets redirected away from pages that were never gated.
 */
export function tabForPath(path: string): NavItemKey | null {
  const first = path.split("/").filter(Boolean)[0];
  return (ALL_NAV_ITEMS.find((i) => i.key === first)?.key ?? null) as NavItemKey | null;
}

export function breadcrumbForTab(tab: NavItemKey | null): string {
  return ALL_NAV_ITEMS.find((i) => i.key === tab)?.breadcrumb ?? "PeoplePay360";
}

export function sectionForTab(tab: NavItemKey | null): string | null {
  return NAV_SECTIONS.find((s) => s.items.some((i) => i.key === tab))?.title ?? null;
}

/**
 * Where to send a user who has just logged in, or who tried to open a page
 * they may not see.
 *
 * This must only ever return a path the user can actually open: the route
 * guard redirects here, so returning a forbidden path (as an unconditional
 * "/dashboard" fallback did) puts the app in a redirect loop and surfaces a
 * "Missing required permission(s)" toast on every hop. A user holding only
 * the self-service baseline has no org-wide page at all, so they land in My
 * Workspace.
 */
export function homePathForRole(can: (permission: Permission) => boolean, role: Role | null): string {
  const first = ALL_NAV_ITEMS.find((item) => isNavItemVisible(item, can, role));
  return first ? pathForTab(first.key) : "/my-profile";
}
