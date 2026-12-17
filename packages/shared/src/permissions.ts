/**
 * The permission matrix (old `core/permissions.py`), in one naming style: `domain:action`.
 * Self-service, shared reads, people writes, money writes and admin-only sets, and each role's set.
 *
 * The server enforces it; the UI uses it only to hide what the user can't do.
 * HR_MANAGER owns PEOPLE, HR_PAYROLL_MANAGER owns MONEY. Both read across the line, neither writes
 * across it, and only ADMIN spans both. The invariants are asserted in `permissions.test.ts`.
 */
import type { RoleName } from "./enums.js";

export const PERMISSIONS = [
  // Self-service: every signed-in user, whatever the role.
  "own:profile:read",
  "own:profile:update",
  "own:attendance:read",
  "own:attendance:create",
  "own:timeoff:read",
  "own:timeoff:create",
  "own:payslip:read",
  "own:mail:read",
  "own:notification:read",
  "own:document:read",

  // People
  "employee:read",
  "employee:create",
  "employee:update",
  "employee:delete",
  "contract:read",
  "contract:create",
  "contract:update",
  "contract:delete",
  "schedule:read",
  "schedule:create",
  "schedule:update",
  "schedule:delete",
  "attendance:read",
  "attendance:create",
  "attendance:update",
  "attendance:delete",
  "timeoff:read",
  "timeoff:create",
  "timeoff:update",
  "timeoff:delete",
  "timeoff:approve",
  "organization:read",
  "organization:manage",
  "recruitment:manage",
  "onboarding:manage",

  // Money
  "salary_structure:read",
  "salary_structure:create",
  "salary_structure:update",
  "salary_structure:delete",
  "salary_rule:read",
  "salary_rule:create",
  "salary_rule:update",
  "salary_rule:delete",
  "payrun:read",
  "payrun:create",
  "payrun:update",
  "payrun:delete",
  "payrun:compute",
  "payrun:validate",
  "payrun:pay",
  "payslip:read",
  "payslip:create",
  "payslip:update",
  "payslip:delete",
  "payment:read",
  "payment:update",
  "payroll:simulate",

  // Insight
  "dashboard:read",
  "report:read",

  // Administration: ADMIN only, never delegated.
  "user:manage",
  "audit:read",
  "device:manage",
  "system:admin",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const SELF_SERVICE: readonly Permission[] = PERMISSIONS.filter((p) => p.startsWith("own:"));

/**
 * What both peer managers may read. Read-only by construction. `contract:read` and
 * `schedule:read` are new: the old matrix said a payroll manager must see contracts to explain a
 * payslip, but never granted it (OLD_APP_MAP §9.2).
 */
export const SHARED_READ: readonly Permission[] = [
  "employee:read",
  "contract:read",
  "schedule:read",
  "attendance:read",
  "timeoff:read",
  "organization:read",
  "salary_structure:read",
  "salary_rule:read",
  "payrun:read",
  "payslip:read",
  "payment:read",
  "dashboard:read",
  "report:read",
];

export const PEOPLE_WRITES: readonly Permission[] = [
  "employee:create",
  "employee:update",
  "employee:delete",
  "contract:create",
  "contract:update",
  "contract:delete",
  "schedule:create",
  "schedule:update",
  "schedule:delete",
  "attendance:create",
  "attendance:update",
  "attendance:delete",
  "timeoff:create",
  "timeoff:update",
  "timeoff:delete",
  "timeoff:approve",
  "organization:manage",
  "recruitment:manage",
  "onboarding:manage",
];

export const MONEY_WRITES: readonly Permission[] = [
  "salary_structure:create",
  "salary_structure:update",
  "salary_structure:delete",
  "salary_rule:create",
  "salary_rule:update",
  "salary_rule:delete",
  "payrun:create",
  "payrun:update",
  "payrun:delete",
  "payrun:compute",
  "payrun:validate",
  "payrun:pay",
  "payslip:create",
  "payslip:update",
  "payslip:delete",
  "payment:update",
  "payroll:simulate",
];

export const ADMIN_ONLY: readonly Permission[] = [
  "user:manage",
  "audit:read",
  "device:manage",
  "system:admin",
];

export const ROLE_PERMISSIONS: Readonly<Record<RoleName, ReadonlySet<Permission>>> = {
  ADMIN: new Set(PERMISSIONS),
  HR_MANAGER: new Set([...SELF_SERVICE, ...SHARED_READ, ...PEOPLE_WRITES]),
  HR_PAYROLL_MANAGER: new Set([...SELF_SERVICE, ...SHARED_READ, ...MONEY_WRITES]),
  HR_PAYROLL_USER: new Set(SELF_SERVICE),
  USER: new Set(SELF_SERVICE),
};

export const ROLE_DESCRIPTIONS: Readonly<Record<RoleName, string>> = {
  ADMIN:
    "Unlimited access. Manages users and devices, reads the audit log, and can do every HR and payroll action.",
  HR_MANAGER:
    "Owns the people side: employees, contracts, working schedules, attendance and leave approvals. Reads payroll but does not run it.",
  HR_PAYROLL_MANAGER:
    "Owns the money side: payruns, payslips, payments and salary configuration. Reads people data but does not approve leave or write contracts.",
  HR_PAYROLL_USER: "Self-service only: own profile, payslips, time off and inbox.",
  USER: "Self-service only: own profile, attendance, leave requests and payslips.",
};

/** Every permission granted by any of the roles (self-service is always included). */
export function permissionsFor(roles: Iterable<RoleName>): Set<Permission> {
  const granted = new Set<Permission>(SELF_SERVICE);
  for (const role of roles) for (const p of ROLE_PERMISSIONS[role]) granted.add(p);
  return granted;
}

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}
