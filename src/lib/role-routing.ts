import { Role, RoleCode } from "@/types";

export function normalizeRoleCode(role: Role | RoleCode | string | null | undefined): RoleCode {
  if (!role) return "USER";
  const r = role.toUpperCase().replace(/\s+/g, "_");
  if (r === "ADMIN") return "ADMIN";
  if (r === "HR_MANAGER") return "HR_MANAGER";
  if (r === "HR_PAYROLL_MANAGER") return "HR_PAYROLL_MANAGER";
  // Covers USER and HR_PAYROLL_USER alike: both are the self-service tier.
  return "USER";
}

export function getRoleDashboardUrl(role: Role | RoleCode | string | null | undefined): string {
  const code = normalizeRoleCode(role);
  switch (code) {
    case "ADMIN":
      return "/admin/dashboard";
    case "HR_MANAGER":
      return "/hr/dashboard";
    case "HR_PAYROLL_MANAGER":
      return "/hr-payroll/dashboard";
    case "USER":
    default:
      return "/user/dashboard";
  }
}

export function isRoleAllowedForPath(role: Role | RoleCode | string | null | undefined, pathname: string): boolean {
  const code = normalizeRoleCode(role);
  if (pathname.startsWith("/admin")) {
    return code === "ADMIN";
  }
  if (pathname.startsWith("/hr-payroll")) {
    return code === "HR_PAYROLL_MANAGER" || code === "ADMIN";
  }
  if (pathname.startsWith("/hr")) {
    return code === "HR_MANAGER" || code === "ADMIN";
  }
  if (pathname.startsWith("/user")) {
    return true; // All authenticated users can access self-service workspace
  }
  return true;
}

export const DEMO_USERS = [
  {
    roleCode: "ADMIN" as const,
    roleLabel: "Admin",
    email: "admin@peoplepay360.com",
    password: "Password123!",
    description: "Enterprise oversight, audit logs, organization structure, global access",
    badgeColor: "bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800",
  },
  {
    roleCode: "HR_MANAGER" as const,
    roleLabel: "HR Manager",
    email: "hr.manager@peoplepay360.com",
    password: "Password123!",
    description: "People directory, recruitment pipeline, onboarding checklist, leave approvals",
    badgeColor: "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
  },
  {
    roleCode: "HR_PAYROLL_MANAGER" as const,
    roleLabel: "HR Payroll Manager",
    email: "payroll.manager@peoplepay360.com",
    password: "Password123!",
    description: "Payroll computation, salary rules, payruns, payslips, deductions",
    badgeColor: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  },
  {
    roleCode: "USER" as const,
    roleLabel: "Employee User",
    email: "user@peoplepay360.com",
    password: "Password123!",
    description: "Employee self-service: attendance clock-in, leave apply, payslip preview",
    badgeColor: "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  },
  // The second self-service account. It was missing here, so it had no quick
  // login button and looked like an account that could not sign in - it works
  // when typed by hand. Keeping both listed matters because they are linked to
  // different employees (EMP-1001 and EMP-1002), which is what makes it
  // possible to check that one employee never sees the other's data.
  {
    roleCode: "USER" as const,
    roleLabel: "Employee User (2)",
    email: "payroll.user@peoplepay360.com",
    password: "Password123!",
    description: "Second self-service employee (EMP-1002), for testing data isolation",
    badgeColor: "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  },
];
