"""SQLAlchemy models. Importing this package registers every table on Base."""

from app.models.auth import (  # noqa: F401
    AuditLog,
    Organization,
    Permission,
    Role,
    User,
    role_permissions,
    user_roles,
)
from app.models.hr import (  # noqa: F401
    Attendance,
    Contract,
    Employee,
    TimeOffAllocation,
    TimeOffRequest,
    TimeOffType,
    WorkingSchedule,
    WorkingScheduleDay,
)
from app.models.mail import Mail  # noqa: F401
from app.models.payroll import (  # noqa: F401
    EmailDeliveryLog,
    Payment,
    Payrun,
    Payslip,
    PayslipLine,
    SalaryRule,
    SalaryStructure,
)

from app.models.documents import EmployeeDocument  # noqa: F401
from app.models.notifications import Notification  # noqa: F401
from app.models.onboarding import OnboardingTask  # noqa: F401
from app.models.organization import Department, Designation, Location  # noqa: F401
from app.models.recruitment import Candidate, RecruitmentJob  # noqa: F401

__all__ = [
    "AuditLog", "Organization", "Permission", "Role", "User",
    "role_permissions", "user_roles",
    "Attendance", "Contract", "Employee", "TimeOffAllocation", "TimeOffRequest",
    "TimeOffType", "WorkingSchedule", "WorkingScheduleDay",
    "Mail",
    "EmailDeliveryLog", "Payment", "Payrun", "Payslip", "PayslipLine",
    "SalaryRule", "SalaryStructure",
    "Department", "Designation", "Location",
    "RecruitmentJob", "Candidate",
    "OnboardingTask",
    "EmployeeDocument",
    "Notification",
]
