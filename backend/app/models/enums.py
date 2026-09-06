"""Domain enumerations shared across models, schemas and engines."""

from __future__ import annotations

from enum import StrEnum


class RoleName(StrEnum):
    """The four roles, in descending authority.

    ADMIN is the single unlimited role - it holds every permission that
    exists and is the only tier that can administer users, roles and the
    audit log. Beneath it sit two PEER specialists that split the operational
    work of the product and deliberately do NOT overlap:

      - HR_PAYROLL_MANAGER owns MONEY: payruns, payslips, payments, salary
        structures and rules, payroll simulation. It does not approve leave
        or write contracts - those are people decisions.
      - HR_MANAGER owns PEOPLE: employees, contracts, working schedules,
        attendance, and time-off approval. It does not compute, validate or
        pay payroll - that is money.

    Neither peer is above the other; each is complete within its own domain
    and read-only into the other's, so the two can work side by side without
    stepping on each other. Only ADMIN spans both.

    HR_PAYROLL_USER is the self-service tier - own profile, own payslips,
    own time off, own inbox, and nothing about anyone else.

    There is deliberately no EMPLOYEE role: every person in the org is an
    Employee record (app.models.hr.Employee), and self-service permissions
    are a baseline every logged-in User gets automatically - see
    app.core.permissions.SELF_SERVICE - regardless of whether they also
    hold one of these roles. A user with none of these roles still gets
    exactly that baseline, nothing more.
    """

    USER = "USER"
    HR_PAYROLL_USER = "HR_PAYROLL_USER"
    HR_MANAGER = "HR_MANAGER"
    HR_PAYROLL_MANAGER = "HR_PAYROLL_MANAGER"
    ADMIN = "ADMIN"


class EmployeeType(StrEnum):
    FULL_TIME = "FULL_TIME"
    PART_TIME = "PART_TIME"
    CONTRACT = "CONTRACT"
    INTERN = "INTERN"


class EmployeeStatus(StrEnum):
    ACTIVE = "ACTIVE"
    INACTIVE = "INACTIVE"
    ON_LEAVE = "ON_LEAVE"
    TERMINATED = "TERMINATED"


class ContractStatus(StrEnum):
    DRAFT = "DRAFT"
    ACTIVE = "ACTIVE"
    EXPIRED = "EXPIRED"
    TERMINATED = "TERMINATED"
    CANCELLED = "CANCELLED"


class WageType(StrEnum):
    MONTHLY = "MONTHLY"
    ANNUAL = "ANNUAL"
    HOURLY = "HOURLY"
    DAILY = "DAILY"


class ScheduleType(StrEnum):
    FIXED = "FIXED"
    FLEXIBLE = "FLEXIBLE"
    SHIFT_BASED = "SHIFT_BASED"
    REMOTE = "REMOTE"


class AttendanceStatus(StrEnum):
    PRESENT = "PRESENT"
    LATE = "LATE"
    ABSENT = "ABSENT"
    HALF_DAY = "HALF_DAY"
    OVERTIME = "OVERTIME"
    MISSING_CHECKOUT = "MISSING_CHECKOUT"
    CORRECTED = "CORRECTED"


class TimeOffUnit(StrEnum):
    DAYS = "DAYS"
    HOURS = "HOURS"


class TimeOffStatus(StrEnum):
    DRAFT = "DRAFT"
    SUBMITTED = "SUBMITTED"
    APPROVED = "APPROVED"
    REFUSED = "REFUSED"
    CANCELLED = "CANCELLED"


class AllocationStatus(StrEnum):
    DRAFT = "DRAFT"
    CONFIRMED = "CONFIRMED"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


class RuleCategory(StrEnum):
    BASIC = "BASIC"
    ALLOWANCE = "ALLOWANCE"
    GROSS = "GROSS"
    DEDUCTION = "DEDUCTION"
    CONTRIBUTION = "CONTRIBUTION"
    NET = "NET"


class ComputationType(StrEnum):
    FIXED = "FIXED"
    PERCENTAGE = "PERCENTAGE"
    FORMULA = "FORMULA"


class PayrunStatus(StrEnum):
    DRAFT = "DRAFT"
    CALCULATING = "CALCULATING"
    UNDER_REVIEW = "UNDER_REVIEW"
    APPROVED = "APPROVED"
    FINALIZED = "FINALIZED"
    COMPUTED = "COMPUTED"
    VALIDATED = "VALIDATED"
    PAID = "PAID"
    CANCELLED = "CANCELLED"


class PayslipStatus(StrEnum):
    DRAFT = "DRAFT"
    COMPUTED = "COMPUTED"
    VALIDATED = "VALIDATED"
    PAID = "PAID"
    CANCELLED = "CANCELLED"


class PaymentStatus(StrEnum):
    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    PAID = "PAID"
    FAILED = "FAILED"


class PaymentMethod(StrEnum):
    BANK_TRANSFER = "BANK_TRANSFER"
    CHEQUE = "CHEQUE"
    CASH = "CASH"
    OTHER = "OTHER"


class Severity(StrEnum):
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"
    BLOCKER = "BLOCKER"


class RecordState(StrEnum):
    """Lifecycle state of any archivable record.

    This product never hard-deletes: payroll, contracts and attendance are
    financial and legal history, and a row that vanishes takes an audit
    trail with it. Instead every archivable entity carries one of these
    states, and the destructive-sounding action in the UI is ARCHIVED -
    reversible, still queryable, and excluded from the default list.
    """

    ACTIVE = "ACTIVE"
    ARCHIVED = "ARCHIVED"
