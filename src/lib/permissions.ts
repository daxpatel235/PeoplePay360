import { Role } from "@/types";

/**
 * Capability keys used across the app to gate actions and navigation.
 * Kept flat and explicit (WOLF-ERP style `can(permission)` check) rather than
 * a nested RBAC tree, since there is no backend to enforce it anyway.
 */
export type Permission =
  | "employee:view"
  | "employee:edit"
  | "contract:view"
  | "contract:edit"
  | "schedule:view"
  | "schedule:edit"
  | "attendance:view"
  | "attendance:edit"
  | "timeoff:view"
  | "timeoff:approve"
  | "salary:view"
  | "salary:edit"
  | "payrun:view"
  | "payrun:run"
  | "payrun:approve"
  | "payslip:view"
  | "payslip:generate"
  | "payment:view"
  | "payment:disburse"
  | "reports:view"
  | "settings:manage-users";

const ALL: Permission[] = [
  "employee:view",
  "employee:edit",
  "contract:view",
  "contract:edit",
  "schedule:view",
  "schedule:edit",
  "attendance:view",
  "attendance:edit",
  "timeoff:view",
  "timeoff:approve",
  "salary:view",
  "salary:edit",
  "payrun:view",
  "payrun:run",
  "payrun:approve",
  "payslip:view",
  "payslip:generate",
  "payment:view",
  "payment:disburse",
  "reports:view",
  "settings:manage-users",
];

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  Admin: ALL,
  "HR Manager": [
    "employee:view",
    "employee:edit",
    "contract:view",
    "contract:edit",
    "schedule:view",
    "schedule:edit",
    "attendance:view",
    "attendance:edit",
    "timeoff:view",
    "timeoff:approve",
    "salary:view",
    "payrun:view",
    "payslip:view",
    "payment:view",
    "reports:view",
  ],
  "HR Payroll User": [
    "employee:view",
    "contract:view",
    "schedule:view",
    "attendance:view",
    "timeoff:view",
    "salary:view",
    "salary:edit",
    "payrun:view",
    "payrun:run",
    "payslip:view",
    "payslip:generate",
    "payment:view",
    "reports:view",
  ],
  "HR Payroll Manager": [
    "employee:view",
    "contract:view",
    "schedule:view",
    "attendance:view",
    "timeoff:view",
    "salary:view",
    "salary:edit",
    "payrun:view",
    "payrun:run",
    "payrun:approve",
    "payslip:view",
    "payslip:generate",
    "payment:view",
    "payment:disburse",
    "reports:view",
  ],
};

export function permissionsForRole(role: Role): Set<Permission> {
  return new Set(ROLE_PERMISSIONS[role] ?? []);
}

export function roleCan(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
