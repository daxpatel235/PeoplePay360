/**
 * Frontend capability keys, mapped onto the backend's real permission codes
 * (backend/app/core/permissions.py). The backend is the source of truth -
 * AuthContext.can() checks the server-issued `permissions` array on the
 * logged-in user, refreshed on every login and on demand; this file only
 * translates the app's stable UI vocabulary (`payrun:approve`, etc.) into
 * the one or more backend codes that must be present for it to be true.
 *
 * There is no per-role table here anymore: what a given role can do is
 * decided entirely server-side (and can be changed per-user by an HR
 * Manager from Roles & Access), so the frontend must never hardcode role
 * capabilities - it only asks "does this user's server-issued permission
 * set satisfy this UI action's requirement".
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
  | "settings:manage-users"
  | "roles:manage"
  | "own:profile"
  | "own:payslip"
  | "own:timeoff"
  | "own:mail";

/** Every backend code that would satisfy this UI permission (any one is enough). */
const PERMISSION_MAP: Record<Permission, string[]> = {
  "employee:view": ["employee:read"],
  "employee:edit": ["employee:create", "employee:update"],
  "contract:view": ["contract:read"],
  "contract:edit": ["contract:create", "contract:update"],
  "schedule:view": ["schedule:read"],
  "schedule:edit": ["schedule:create", "schedule:update"],
  "attendance:view": ["attendance:read"],
  "attendance:edit": ["attendance:create", "attendance:update"],
  "timeoff:view": ["timeoff:read"],
  "timeoff:approve": ["timeoff:approve"],
  "salary:view": ["salary_structure:read", "salary_rule:read"],
  "salary:edit": ["salary_structure:update", "salary_rule:update"],
  "payrun:view": ["payrun:read"],
  "payrun:run": ["payrun:create", "payrun:compute"],
  "payrun:approve": ["payrun:validate"],
  "payslip:view": ["payslip:read"],
  "payslip:generate": ["payslip:create"],
  "payment:view": ["payment:read"],
  "payment:disburse": ["payrun:pay", "payment:update"],
  "reports:view": ["report:read", "dashboard:read"],
  "settings:manage-users": ["user:manage"],
  "roles:manage": ["role:manage"],
  "own:profile": ["own:profile:read"],
  "own:payslip": ["own:payslip:read"],
  "own:timeoff": ["own:timeoff:read"],
  "own:mail": ["own:mail:read"],
};

/** True if the user's effective backend permission codes satisfy `permission`. */
export function hasPermission(codes: readonly string[], permission: Permission): boolean {
  const required = PERMISSION_MAP[permission] ?? [];
  if (required.length === 0) return false;
  const owned = new Set(codes);
  return required.some((code) => owned.has(code));
}
