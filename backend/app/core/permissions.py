"""Permission catalogue and the role -> permission matrix.

Authorization is enforced server-side from this matrix; the frontend's role
checks are presentation only and are never trusted.
"""

from __future__ import annotations

from app.models.enums import RoleName


class P:
    """Permission codes, grouped by domain."""

    # Self-service
    OWN_PROFILE_READ = "own:profile:read"
    OWN_PROFILE_UPDATE = "own:profile:update"
    OWN_ATTENDANCE_READ = "own:attendance:read"
    OWN_ATTENDANCE_CREATE = "own:attendance:create"
    OWN_TIMEOFF_READ = "own:timeoff:read"
    OWN_TIMEOFF_CREATE = "own:timeoff:create"
    OWN_PAYSLIP_READ = "own:payslip:read"
    OWN_MAIL_READ = "own:mail:read"

    # Employees
    EMPLOYEE_READ = "employee:read"
    EMPLOYEE_CREATE = "employee:create"
    EMPLOYEE_UPDATE = "employee:update"
    EMPLOYEE_DELETE = "employee:delete"

    # Contracts
    CONTRACT_READ = "contract:read"
    CONTRACT_CREATE = "contract:create"
    CONTRACT_UPDATE = "contract:update"
    CONTRACT_DELETE = "contract:delete"

    # Working schedules
    SCHEDULE_READ = "schedule:read"
    SCHEDULE_CREATE = "schedule:create"
    SCHEDULE_UPDATE = "schedule:update"
    SCHEDULE_DELETE = "schedule:delete"

    # Attendance
    ATTENDANCE_READ = "attendance:read"
    ATTENDANCE_CREATE = "attendance:create"
    ATTENDANCE_UPDATE = "attendance:update"
    ATTENDANCE_DELETE = "attendance:delete"

    # Time off
    TIMEOFF_READ = "timeoff:read"
    TIMEOFF_CREATE = "timeoff:create"
    TIMEOFF_UPDATE = "timeoff:update"
    TIMEOFF_DELETE = "timeoff:delete"
    TIMEOFF_APPROVE = "timeoff:approve"

    # Salary configuration
    SALARY_STRUCTURE_READ = "salary_structure:read"
    SALARY_STRUCTURE_CREATE = "salary_structure:create"
    SALARY_STRUCTURE_UPDATE = "salary_structure:update"
    SALARY_STRUCTURE_DELETE = "salary_structure:delete"
    SALARY_RULE_READ = "salary_rule:read"
    SALARY_RULE_CREATE = "salary_rule:create"
    SALARY_RULE_UPDATE = "salary_rule:update"
    SALARY_RULE_DELETE = "salary_rule:delete"

    # Payruns
    PAYRUN_READ = "payrun:read"
    PAYRUN_CREATE = "payrun:create"
    PAYRUN_UPDATE = "payrun:update"
    PAYRUN_DELETE = "payrun:delete"
    PAYRUN_COMPUTE = "payrun:compute"
    PAYRUN_VALIDATE = "payrun:validate"
    PAYRUN_PAY = "payrun:pay"

    # Payslips
    PAYSLIP_READ = "payslip:read"
    PAYSLIP_CREATE = "payslip:create"
    PAYSLIP_UPDATE = "payslip:update"
    PAYSLIP_DELETE = "payslip:delete"

    # Payments
    PAYMENT_READ = "payment:read"
    PAYMENT_UPDATE = "payment:update"

    # Analytics / ops
    DASHBOARD_READ = "dashboard:read"
    REPORT_READ = "report:read"
    AUDIT_READ = "audit:read"
    PAYROLL_SIMULATE = "payroll:simulate"

    # Administration - held only by HR_MANAGER, the sole top authority.
    USER_MANAGE = "user:manage"
    ROLE_MANAGE = "role:manage"
    SYSTEM_ADMIN = "system:admin"

    # Delegated, scoped administration - held by HR_PAYROLL_MANAGER. Lets a
    # Payroll Manager manage the permissions of the HR Payroll Users
    # assigned to them (managed_by_id), without granting the org-wide
    # USER_MANAGE/ROLE_MANAGE authority that stays exclusive to HR_MANAGER.
    PAYROLL_USER_MANAGE = "payroll_user:manage"


SELF_SERVICE = {
    P.OWN_PROFILE_READ,
    P.OWN_PROFILE_UPDATE,
    P.OWN_ATTENDANCE_READ,
    P.OWN_ATTENDANCE_CREATE,
    P.OWN_TIMEOFF_READ,
    P.OWN_TIMEOFF_CREATE,
    P.OWN_PAYSLIP_READ,
    P.OWN_MAIL_READ,
}
"""Baseline rights every authenticated User has, regardless of role.

There is no EMPLOYEE role to hold these: they are granted directly in
User.permission_codes (see app.models.auth.User) to anyone logged in, so a
user with none of the three assignable roles still gets exactly this -
view their own profile/payslips/attendance, request their own time off -
and nothing more.
"""

# HR Payroll User: purely self-service. This role exists so an org can mark
# someone "payroll-user tier" for hierarchy/reporting purposes (see
# managed_by_id under a specific HR Payroll Manager), but it grants no
# org-wide read/write of anyone else's data - only the My Workspace
# surface (own profile, own payslips, own time-off, own mail) via
# SELF_SERVICE, identical to what a roleless baseline user already has.
# Listed here for ROLE_PERMISSIONS completeness even though it adds
# nothing on top of the baseline every authenticated user already holds.
#
# Previously this role also carried org-wide payroll-operator permissions
# (employee:read, payrun:create/compute, payslip:create/update, etc.) from
# before My Workspace existed. That was removed: a role meant to see "only
# their related, not others" cannot also list every employee or draft
# payruns for the whole org. That day-to-day payroll-drafting capability
# now lives solely on HR_PAYROLL_MANAGER below, which no longer inherits
# it from this role and instead is granted directly.
HR_PAYROLL_USER_PERMS = SELF_SERVICE

# HR Payroll Manager: full payroll authority end to end - drafts, computes,
# validates and pays a payrun, edits salary configuration, and approves
# time off for their own HR Payroll Users - plus the HR operations a
# payroll manager needs day to day. Still cannot manage roles/users or
# read the audit log - that stays with HR Manager. Built directly (not by
# extending HR_PAYROLL_USER_PERMS) since that role no longer carries any
# payroll-ops permissions to inherit.
HR_PAYROLL_MANAGER_PERMS = SELF_SERVICE | {
    P.EMPLOYEE_READ, P.EMPLOYEE_CREATE, P.EMPLOYEE_UPDATE,
    P.CONTRACT_READ, P.CONTRACT_CREATE, P.CONTRACT_UPDATE,
    P.SCHEDULE_READ, P.SCHEDULE_CREATE, P.SCHEDULE_UPDATE,
    P.ATTENDANCE_READ, P.ATTENDANCE_CREATE, P.ATTENDANCE_UPDATE, P.ATTENDANCE_DELETE,
    P.TIMEOFF_READ, P.TIMEOFF_CREATE, P.TIMEOFF_UPDATE, P.TIMEOFF_APPROVE,
    P.SALARY_STRUCTURE_READ, P.SALARY_STRUCTURE_CREATE, P.SALARY_STRUCTURE_UPDATE, P.SALARY_STRUCTURE_DELETE,
    P.SALARY_RULE_READ, P.SALARY_RULE_CREATE, P.SALARY_RULE_UPDATE, P.SALARY_RULE_DELETE,
    P.PAYRUN_READ, P.PAYRUN_CREATE, P.PAYRUN_UPDATE, P.PAYRUN_COMPUTE, P.PAYRUN_DELETE, P.PAYRUN_VALIDATE, P.PAYRUN_PAY,
    P.PAYSLIP_READ, P.PAYSLIP_CREATE, P.PAYSLIP_UPDATE, P.PAYSLIP_DELETE,
    P.PAYMENT_READ, P.PAYMENT_UPDATE,
    P.PAYROLL_SIMULATE,
    P.DASHBOARD_READ, P.REPORT_READ,
    # Scoped authority over their own HR Payroll Users (see
    # UserManagementService) - not the org-wide user:manage/role:manage
    # that stays exclusive to HR_MANAGER.
    P.PAYROLL_USER_MANAGE,
}

ALL_PERMISSIONS: set[str] = {
    value
    for key, value in vars(P).items()
    if not key.startswith("_") and isinstance(value, str)
}

# HR Manager is the sole top authority: every permission that exists,
# including former-Admin powers (user:manage, role:manage, system:admin,
# audit:read) plus full HR/payroll access. There is no separate ADMIN role.
HR_MANAGER_PERMS = set(ALL_PERMISSIONS)

ROLE_PERMISSIONS: dict[str, set[str]] = {
    RoleName.HR_PAYROLL_USER: HR_PAYROLL_USER_PERMS,
    RoleName.HR_PAYROLL_MANAGER: HR_PAYROLL_MANAGER_PERMS,
    RoleName.HR_MANAGER: HR_MANAGER_PERMS,
}

# Roles an HR Manager is allowed to assign to another user. HR_MANAGER itself
# is intentionally excluded from self-service reassignment via the API to
# avoid a manager accidentally locking themselves out; promoting a new HR
# Manager is a deliberate, separate action (see UserManagementService).
#
# There is no EMPLOYEE entry here: clearing a user's roles entirely (see
# UserManagementService.assign_role, role=None) is how a user is left with
# only the self-service baseline - "just an employee" is the absence of an
# assignable role, not one of its own.
ASSIGNABLE_ROLES: tuple[str, ...] = (
    RoleName.HR_PAYROLL_USER,
    RoleName.HR_PAYROLL_MANAGER,
)

# HR_MANAGER manages HR Payroll Managers only - a strict, non-overlapping
# split with PAYROLL_MANAGER_ASSIGNABLE_ROLES below. It never assigns
# HR_PAYROLL_USER directly; that tier is fully delegated to each Payroll
# Manager (HR Manager still has a read-only, grouped view of it - see
# UserManagementService.list_payroll_roster).
ASSIGNABLE_ROLES_FOR_HR_MANAGER: tuple[str, ...] = (RoleName.HR_PAYROLL_MANAGER,)

# What an HR_PAYROLL_MANAGER may assign to their own HR Payroll Users - just
# the one tier beneath them. They can never promote someone to
# HR_PAYROLL_MANAGER; only HR_MANAGER can do that.
PAYROLL_MANAGER_ASSIGNABLE_ROLES: tuple[str, ...] = (RoleName.HR_PAYROLL_USER,)

PERMISSION_DESCRIPTIONS: dict[str, str] = {
    P.OWN_PROFILE_READ: "View own employee profile",
    P.OWN_PROFILE_UPDATE: "Update own contact and personal details",
    P.OWN_ATTENDANCE_READ: "View own attendance",
    P.OWN_ATTENDANCE_CREATE: "Record own attendance",
    P.OWN_TIMEOFF_READ: "View own time off",
    P.OWN_TIMEOFF_CREATE: "Request own time off",
    P.OWN_PAYSLIP_READ: "View own payslips",
    P.OWN_MAIL_READ: "View own inbox",
    P.TIMEOFF_APPROVE: "Approve or refuse time off requests",
    P.PAYRUN_COMPUTE: "Compute payroll for a payrun",
    P.PAYRUN_VALIDATE: "Validate and finalize a payrun",
    P.PAYRUN_PAY: "Mark a payrun as paid",
    P.PAYROLL_SIMULATE: "Run non-destructive payroll simulations",
    P.SYSTEM_ADMIN: "Full system administration",
    P.PAYROLL_USER_MANAGE: "Manage role and permissions of own HR Payroll Users",
}
