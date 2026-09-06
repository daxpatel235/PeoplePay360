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

    # Administration - held only by ADMIN, the sole unlimited role. There is
    # no way to delegate any of these: the four-role matrix is fixed, so a
    # non-Admin can never be granted authority over another user.
    USER_MANAGE = "user:manage"
    ROLE_MANAGE = "role:manage"
    SYSTEM_ADMIN = "system:admin"

    # Granular standard codes
    ADMIN_MANAGE = "admin.manage"
    USERS_MANAGE = "users.manage"
    ROLES_MANAGE = "roles.manage"
    PERMISSIONS_MANAGE = "permissions.manage"
    SYSTEM_SETTINGS_MANAGE = "system_settings.manage"
    AUDIT_LOGS_READ = "audit_logs.read"

    EMPLOYEES_READ = "employees.read"
    EMPLOYEES_CREATE = "employees.create"
    EMPLOYEES_UPDATE = "employees.update"
    EMPLOYEES_DELETE = "employees.delete"
    ATTENDANCE_MANAGE = "attendance.manage"
    LEAVE_MANAGE = "leave.manage"
    RECRUITMENT_MANAGE = "recruitment.manage"
    ONBOARDING_MANAGE = "onboarding.manage"
    HR_REPORTS_READ = "hr_reports.read"

    PAYROLL_READ = "payroll.read"
    PAYROLL_CALCULATE = "payroll.calculate"
    PAYROLL_PROCESS = "payroll.process"
    PAYROLL_APPROVE = "payroll.approve"
    PAYROLL_FINALIZE = "payroll.finalize"
    PAYROLL_ADJUST = "payroll.adjust"
    SALARY_STRUCTURE_MANAGE = "salary_structure.manage"
    SALARY_COMPONENTS_MANAGE = "salary_components.manage"
    PAYSLIP_GENERATE = "payslip.generate"
    PAYSLIP_READ_ALL = "payslip.read"
    PAYROLL_REPORTS_READ = "payroll_reports.read"

    PROFILE_READ_SELF = "profile.read.self"
    PROFILE_UPDATE_SELF = "profile.update.self"
    ATTENDANCE_READ_SELF = "attendance.read.self"
    LEAVE_CREATE_SELF = "leave.create.self"
    LEAVE_READ_SELF = "leave.read.self"
    PAYSLIP_READ_SELF = "payslip.read.self"


SELF_SERVICE = {
    P.OWN_PROFILE_READ,
    P.OWN_PROFILE_UPDATE,
    P.OWN_ATTENDANCE_READ,
    P.OWN_ATTENDANCE_CREATE,
    P.OWN_TIMEOFF_READ,
    P.OWN_TIMEOFF_CREATE,
    P.OWN_PAYSLIP_READ,
    P.OWN_MAIL_READ,
    P.PROFILE_READ_SELF,
    P.PROFILE_UPDATE_SELF,
    P.ATTENDANCE_READ_SELF,
    P.LEAVE_CREATE_SELF,
    P.LEAVE_READ_SELF,
    P.PAYSLIP_READ_SELF,
}
"""Baseline rights every authenticated User has, regardless of role.

There is no separate role needed to hold these: they are granted directly in
User.permission_codes to anyone logged in, ensuring a baseline self-service experience.
"""

USER_PERMS = SELF_SERVICE
HR_PAYROLL_USER_PERMS = USER_PERMS

# ---------------------------------------------------------------------------
# The two peer specialists.
#
# HR_MANAGER owns PEOPLE, HR_PAYROLL_MANAGER owns MONEY. Neither is above
# the other and neither can do the other's job: the split below is the whole
# point of the role model, so it is expressed as two explicit, disjoint sets
# of WRITE permissions over a shared read surface.
#
# Each peer can READ into the other's domain - a payroll manager must see
# employees and contracts to explain a payslip; an HR manager must see
# payruns and payslips to answer "was she paid for that leave?" - but the
# verbs that change money or decide people belong to exactly one of them.
# ---------------------------------------------------------------------------

# Read surface both peers share. Read-only by construction: no :create,
# :update, :delete, :approve, :compute, :validate or :pay appears here.
_SHARED_READ = {
    P.EMPLOYEE_READ,
    P.EMPLOYEES_READ,
    P.ATTENDANCE_READ,
    P.TIMEOFF_READ,
    P.SALARY_STRUCTURE_READ,
    P.SALARY_RULE_READ,
    P.PAYRUN_READ,
    P.PAYSLIP_READ,
    P.PAYSLIP_READ_ALL,
    P.PAYMENT_READ,
    P.DASHBOARD_READ,
    P.REPORT_READ,
    P.PAYROLL_READ,
    P.HR_REPORTS_READ,
    P.PAYROLL_REPORTS_READ,
}

# HR Manager: the people side, end to end.
HR_MANAGER_PERMS = SELF_SERVICE | _SHARED_READ | {
    P.EMPLOYEE_CREATE, P.EMPLOYEE_UPDATE, P.EMPLOYEE_DELETE,
    P.EMPLOYEES_CREATE, P.EMPLOYEES_UPDATE, P.EMPLOYEES_DELETE,
    P.CONTRACT_READ, P.CONTRACT_CREATE, P.CONTRACT_UPDATE, P.CONTRACT_DELETE,
    P.SCHEDULE_READ, P.SCHEDULE_CREATE, P.SCHEDULE_UPDATE, P.SCHEDULE_DELETE,
    P.ATTENDANCE_CREATE, P.ATTENDANCE_UPDATE, P.ATTENDANCE_DELETE,
    P.ATTENDANCE_MANAGE,
    P.TIMEOFF_CREATE, P.TIMEOFF_UPDATE, P.TIMEOFF_DELETE, P.TIMEOFF_APPROVE,
    P.LEAVE_MANAGE,
    P.RECRUITMENT_MANAGE,
    P.ONBOARDING_MANAGE,
}

# HR Payroll Manager: the money side, end to end.
HR_PAYROLL_MANAGER_PERMS = SELF_SERVICE | _SHARED_READ | {
    P.SALARY_STRUCTURE_CREATE, P.SALARY_STRUCTURE_UPDATE, P.SALARY_STRUCTURE_DELETE,
    P.SALARY_STRUCTURE_MANAGE,
    P.SALARY_RULE_CREATE, P.SALARY_RULE_UPDATE, P.SALARY_RULE_DELETE,
    P.SALARY_COMPONENTS_MANAGE,
    P.PAYRUN_CREATE, P.PAYRUN_UPDATE, P.PAYRUN_DELETE,
    P.PAYRUN_COMPUTE, P.PAYRUN_VALIDATE, P.PAYRUN_PAY,
    P.PAYROLL_CALCULATE, P.PAYROLL_PROCESS, P.PAYROLL_APPROVE, P.PAYROLL_FINALIZE, P.PAYROLL_ADJUST,
    P.PAYSLIP_CREATE, P.PAYSLIP_UPDATE, P.PAYSLIP_DELETE,
    P.PAYSLIP_GENERATE,
    P.PAYMENT_UPDATE,
    P.PAYROLL_SIMULATE,
}

ALL_PERMISSIONS: set[str] = {
    value
    for key, value in vars(P).items()
    if not key.startswith("_") and isinstance(value, str)
}

ADMIN_PERMS = set(ALL_PERMISSIONS)

ROLE_PERMISSIONS: dict[str, set[str]] = {
    RoleName.USER: USER_PERMS,
    RoleName.HR_PAYROLL_USER: HR_PAYROLL_USER_PERMS,
    RoleName.HR_MANAGER: HR_MANAGER_PERMS,
    RoleName.HR_PAYROLL_MANAGER: HR_PAYROLL_MANAGER_PERMS,
    RoleName.ADMIN: ADMIN_PERMS,
}

_ADMIN_ONLY = {
    P.USER_MANAGE, P.ROLE_MANAGE, P.SYSTEM_ADMIN, P.AUDIT_READ,
    P.ADMIN_MANAGE, P.USERS_MANAGE, P.ROLES_MANAGE, P.PERMISSIONS_MANAGE,
    P.SYSTEM_SETTINGS_MANAGE, P.AUDIT_LOGS_READ,
}
_PEOPLE_WRITES = HR_MANAGER_PERMS - _SHARED_READ - SELF_SERVICE
_MONEY_WRITES = HR_PAYROLL_MANAGER_PERMS - _SHARED_READ - SELF_SERVICE
assert _PEOPLE_WRITES & _MONEY_WRITES == set(), (
    "HR Manager and HR Payroll Manager must not share any write authority: "
    "people writes and money writes are disjoint by construction."
)
assert P.TIMEOFF_APPROVE in HR_MANAGER_PERMS, "HR Manager must approve time off."
assert P.TIMEOFF_APPROVE not in HR_PAYROLL_MANAGER_PERMS, (
    "HR Payroll Manager must not approve time off."
)
assert not (_ADMIN_ONLY & (HR_MANAGER_PERMS | HR_PAYROLL_MANAGER_PERMS)), (
    "Administration permissions belong to Admin alone."
)

# The four roles that exist. Assigned when an account is created (seed or
# organization registration) and fixed thereafter - there is no runtime
# role-assignment feature, so this list is descriptive, not a menu.
ALL_ROLES: tuple[str, ...] = (
    RoleName.USER,
    RoleName.HR_PAYROLL_USER,
    RoleName.HR_MANAGER,
    RoleName.HR_PAYROLL_MANAGER,
    RoleName.ADMIN,
)

# The two peer roles, for the places that need "is this user one of the two
# specialists?" without caring which.
PEER_MANAGER_ROLES: frozenset[str] = frozenset(
    {RoleName.HR_MANAGER, RoleName.HR_PAYROLL_MANAGER}
)

PERMISSION_DESCRIPTIONS: dict[str, str] = {
    P.OWN_PROFILE_READ: "View own employee profile",
    P.OWN_PROFILE_UPDATE: "Update own contact and personal details",
    P.OWN_ATTENDANCE_READ: "View own attendance",
    P.OWN_ATTENDANCE_CREATE: "Record own attendance",
    P.OWN_TIMEOFF_READ: "View own time off",
    P.OWN_TIMEOFF_CREATE: "Request own time off",
    P.OWN_PAYSLIP_READ: "View own payslips",
    P.OWN_MAIL_READ: "View own inbox",
    P.EMPLOYEE_READ: "View employee records",
    P.EMPLOYEE_CREATE: "Add new employees",
    P.EMPLOYEE_UPDATE: "Edit employee records",
    P.EMPLOYEE_DELETE: "Archive employee records",
    P.CONTRACT_READ: "View contracts",
    P.CONTRACT_CREATE: "Create contracts",
    P.CONTRACT_UPDATE: "Edit, renew and terminate contracts",
    P.CONTRACT_DELETE: "Archive contracts",
    P.SCHEDULE_READ: "View working schedules",
    P.SCHEDULE_CREATE: "Create working schedules",
    P.SCHEDULE_UPDATE: "Edit working schedules",
    P.SCHEDULE_DELETE: "Archive working schedules",
    P.ATTENDANCE_READ: "View attendance records",
    P.ATTENDANCE_CREATE: "Record attendance for employees",
    P.ATTENDANCE_UPDATE: "Correct attendance records",
    P.ATTENDANCE_DELETE: "Archive attendance records",
    P.TIMEOFF_READ: "View time off requests and balances",
    P.TIMEOFF_CREATE: "Create time off types and allocations",
    P.TIMEOFF_UPDATE: "Edit time off types and allocations",
    P.TIMEOFF_DELETE: "Archive time off types and allocations",
    P.TIMEOFF_APPROVE: "Approve or refuse time off requests",
    P.SALARY_STRUCTURE_READ: "View salary structures",
    P.SALARY_STRUCTURE_CREATE: "Create salary structures",
    P.SALARY_STRUCTURE_UPDATE: "Edit salary structures",
    P.SALARY_STRUCTURE_DELETE: "Archive salary structures",
    P.SALARY_RULE_READ: "View salary rules",
    P.SALARY_RULE_CREATE: "Create salary rules",
    P.SALARY_RULE_UPDATE: "Edit salary rules",
    P.SALARY_RULE_DELETE: "Archive salary rules",
    P.PAYRUN_READ: "View payruns",
    P.PAYRUN_CREATE: "Draft a new payrun",
    P.PAYRUN_UPDATE: "Edit a draft payrun",
    P.PAYRUN_DELETE: "Cancel a payrun",
    P.PAYRUN_COMPUTE: "Compute payroll for a payrun",
    P.PAYRUN_VALIDATE: "Validate and finalize a payrun",
    P.PAYRUN_PAY: "Mark a payrun as paid",
    P.PAYSLIP_READ: "View payslips",
    P.PAYSLIP_CREATE: "Generate payslips",
    P.PAYSLIP_UPDATE: "Edit payslips",
    P.PAYSLIP_DELETE: "Cancel payslips",
    P.PAYMENT_READ: "View payments",
    P.PAYMENT_UPDATE: "Release and update payments",
    P.DASHBOARD_READ: "View the organization dashboard",
    P.REPORT_READ: "View and export reports",
    P.AUDIT_READ: "Read the audit log",
    P.PAYROLL_SIMULATE: "Run non-destructive payroll simulations",
    P.USER_MANAGE: "Manage user accounts across the organization",
    P.ROLE_MANAGE: "Assign roles and permissions across the organization",
    P.SYSTEM_ADMIN: "Full system administration",
}

# Human-readable summary of each role, shown on Settings so the split is
# legible without reading this file.
ROLE_DESCRIPTIONS: dict[str, str] = {
    RoleName.ADMIN: (
        "Unlimited access. Reads the audit log and can perform every HR and "
        "payroll action in the system."
    ),
    RoleName.HR_MANAGER: (
        "Owns the people side: employees, contracts, working schedules, "
        "attendance and time-off approvals. Reads payroll but does not run it."
    ),
    RoleName.HR_PAYROLL_MANAGER: (
        "Owns the money side: payruns, payslips, payments and salary "
        "configuration. Reads people data but does not approve leave or "
        "write contracts."
    ),
    RoleName.USER: (
        "Self-service only: personal profile, attendance, leave requests, and "
        "payslips."
    ),
    RoleName.HR_PAYROLL_USER: (
        "Self-service only: own profile, own payslips, own time off and own "
        "inbox."
    ),
}
