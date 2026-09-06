/**
 * Frontend capability keys, mapped onto the backend's real permission codes
 * (backend/app/core/permissions.py). The backend is the source of truth -
 * AuthContext.can() checks the server-issued `permissions` array on the
 * logged-in user, refreshed on every login and on demand; this file only
 * translates the app's stable UI vocabulary (`payrun:approve`, etc.) into
 * the one or more backend codes that must be present for it to be true.
 *
 * There is no per-role table here anymore: what a given role can do is
 * decided entirely server-side by the fixed four-role matrix, so the
 * frontend must never hardcode role capabilities - it only asks "does this
 * user's server-issued permission set satisfy this UI action's requirement".
 *
 * This matters more than ever under the four-role model, where HR Manager
 * and HR Payroll Manager both READ most screens but each may only WRITE in
 * their own domain. That is why view and edit are separate keys throughout:
 * a screen is shown on the view permission, and its actions are
 * individually gated on the edit permission, so a Payroll Manager opening
 * Contracts sees the data without a single button that would 403.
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
  | "timeoff:manage"
  | "salary:view"
  | "salary:edit"
  | "audit:view"
  | "payrun:view"
  | "payrun:run"
  | "payrun:approve"
  | "payrun:pay"
  | "payslip:view"
  | "payslip:generate"
  | "payment:view"
  | "payment:disburse"
  | "dashboard:view"
  | "reports:view"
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
  "timeoff:manage": ["timeoff:create", "timeoff:update"],
  // Both salary screens list structures first (/salary-structures) and read
  // rules through that structure, so structure:read is the one that actually
  // gates them. Accepting salary_rule:read as an alternative would show the
  // pages to a user whose very first request 403s.
  "salary:view": ["salary_structure:read"],
  // Create is listed alongside update: a user holding only the create half
  // still needs the "New ..." affordance to appear.
  "salary:edit": [
    "salary_structure:create",
    "salary_structure:update",
    "salary_rule:create",
    "salary_rule:update",
  ],
  "audit:view": ["audit:read"],
  "payrun:view": ["payrun:read"],
  "payrun:run": ["payrun:create", "payrun:compute"],
  "payrun:approve": ["payrun:validate"],
  // Kept distinct from payrun:approve: validating and paying are separate
  // steps, and a stand-in may hold one without the other.
  "payrun:pay": ["payrun:pay"],
  "payslip:view": ["payslip:read"],
  "payslip:generate": ["payslip:create"],
  "payment:view": ["payment:read"],
  // payment:update alone - NOT payrun:pay. Both actions this key gates (the
  // Mark Settled button and the CSV import) call endpoints that require
  // payment:update specifically, and `hasPermission` is satisfied by any one
  // code in the list. Listing payrun:pay here meant a user holding only that
  // code saw buttons whose very first request 403s.
  "payment:disburse": ["payment:update"],
  // Two separate screens backed by two separate endpoints, so they are two
  // separate capabilities. Mapping both onto one key meant revoking just
  // ONE of the codes left both nav items visible while one of the two
  // endpoints returned 403.
  "dashboard:view": ["dashboard:read"],
  "reports:view": ["report:read"],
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
