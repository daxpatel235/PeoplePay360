"""Idempotent development seed.

Run with:  python -m app.seed
"""

from __future__ import annotations

import random
from datetime import date, time, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, utcnow
from app.core.permissions import (
    ALL_PERMISSIONS,
    PERMISSION_DESCRIPTIONS,
    ROLE_DESCRIPTIONS,
    ROLE_PERMISSIONS,
)
from app.core.security import hash_password
from app.models.auth import Organization, Permission, Role, User
from app.models.enums import (
    AllocationStatus,
    AttendanceStatus,
    ComputationType,
    ContractStatus,
    EmployeeStatus,
    EmployeeType,
    PaymentMethod,
    RoleName,
    RuleCategory,
    ScheduleType,
    TimeOffStatus,
    TimeOffUnit,
    WageType,
)
from app.models.hr import (
    Attendance,
    Contract,
    Employee,
    TimeOffAllocation,
    TimeOffRequest,
    TimeOffType,
    WorkingSchedule,
    WorkingScheduleDay,
)
from app.models.documents import EmployeeDocument
from app.models.notifications import Notification
from app.models.onboarding import OnboardingTask
from app.models.organization import Department, Designation, Location
from app.models.payroll import Payrun, SalaryRule, SalaryStructure
from app.models.recruitment import Candidate, RecruitmentJob
from app.services.audit_service import AuditService
from app.services.mail_service import MailService, time_off_decision_mail
from app.services.payrun_service import PayrunService
from app.services.schedule_service import WorkingScheduleService

# How much history the demo data spans. Attendance runs wider than payroll so
# the current (unpaid) month still has attendance behind it.
ATTENDANCE_MONTHS = 5
PAYROLL_MONTHS = 4

random.seed(360)  # deterministic demo data

DEPARTMENTS = ["Engineering", "Product", "Sales", "Finance", "HR", "Operations"]

AVATAR_PHOTO_IDS = [
    "1534528741775-53994a69daeb",
    "1573496359142-b8d87734a5a2",
    "1507003211169-0a1dd7228f2d",
    "1580489944761-15a19d654956",
    "1500648767791-00dcc994a43e",
    "1544005313-94ddf0286df2",
    "1519085360753-af0119f7cbe7",
    "1573497019940-1c28c88b4f3e",
    "1472099645785-5658abf4ff4e",
    "1567532939604-b6b5b0db2604",
    "1506794778202-cad84cf45f1d",
]

PEOPLE = [
    ("Rahul", "Patel", "Engineering", "Senior Full Stack Engineer", 95000),
    ("Priya", "Shah", "Product", "Product Manager", 110000),
    ("Amit", "Mehta", "Sales", "Enterprise Account Executive", 80000),
    ("Neha", "Desai", "Finance", "Senior Accountant", 72000),
    ("Vikram", "Singh", "HR", "Talent Acquisition Lead", 75000),
    ("Ananya", "Iyer", "Operations", "Operations Analyst", 55000),
    ("Rohan", "Verma", "Engineering", "DevOps Specialist", 88000),
    ("Kavita", "Reddy", "Engineering", "Frontend Architect", 120000),
    ("Suresh", "Nair", "Sales", "Regional Sales Manager", 95000),
    ("Pooja", "Joshi", "HR", "HR Operations Specialist", 48000),
    ("Aditya", "Roy", "Engineering", "Backend Engineer II", 70000),
    ("Meera", "Krishnan", "Product", "UI/UX Designer", 85000),
    ("Arjun", "Gupta", "Engineering", "QA Engineer", 60000),
    ("Sneha", "Kulkarni", "Finance", "Financial Analyst", 65000),
    ("Karan", "Malhotra", "Operations", "Supply Chain Lead", 78000),
    ("Divya", "Menon", "Sales", "Inside Sales Rep", 45000),
    ("Nikhil", "Bose", "Engineering", "Data Engineer", 92000),
    ("Ritu", "Agarwal", "HR", "HR Business Partner", 82000),
    ("Sanjay", "Pillai", "Operations", "Facilities Manager", 52000),
    ("Tanvi", "Chopra", "Product", "Product Analyst", 68000),
    ("Manish", "Rana", "Engineering", "Site Reliability Engineer", 98000),
    ("Ishita", "Banerjee", "Finance", "Payroll Specialist", 58000),
]

# Gender per PEOPLE entry, so demographic cards on the employee profile show
# real values instead of placeholders. Index-aligned with PEOPLE.
GENDERS = [
    "Male", "Female", "Male", "Female", "Male", "Female", "Male", "Female",
    "Male", "Female", "Male", "Female", "Male", "Female", "Male", "Female",
    "Male", "Female", "Male", "Female", "Male", "Female",
]

# Bengaluru localities - the seed already sets city/state/country to
# Bengaluru/Karnataka/India, so street + postal code complete the address.
LOCALITIES = [
    ("Indiranagar", "560038"),
    ("Koramangala", "560034"),
    ("Whitefield", "560066"),
    ("Jayanagar", "560041"),
    ("HSR Layout", "560102"),
    ("Electronic City", "560100"),
    ("Marathahalli", "560037"),
    ("Bellandur", "560103"),
    ("Rajajinagar", "560010"),
    ("Malleshwaram", "560003"),
    ("BTM Layout", "560076"),
]

STREET_TYPES = ["Main Road", "Cross Street", "Avenue", "Layout"]


def _ordinal_suffix(n: int) -> str:
    if 11 <= n % 100 <= 13:
        return "th"
    return {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")


def get_or_create(db: Session, model, defaults: dict | None = None, **filters):
    stmt = select(model).filter_by(**filters)
    instance = db.execute(stmt).scalars().first()
    if instance is not None:
        return instance, False
    params = {**filters, **(defaults or {})}
    instance = model(**params)
    db.add(instance)
    db.flush()
    return instance, True


# --------------------------------------------------------------------------
# Organization (tenant) - everything else in this seed belongs to this one
# --------------------------------------------------------------------------

DEMO_ORG_SLUG = "peoplepay360-demo"


def seed_organization(db: Session) -> Organization:
    org, _ = get_or_create(
        db,
        Organization,
        defaults={"name": "PeoplePay360 Demo Co.", "is_active": True},
        slug=DEMO_ORG_SLUG,
    )
    db.flush()
    return org


# --------------------------------------------------------------------------
# RBAC - global catalogue, not organization-scoped
# --------------------------------------------------------------------------


def seed_permissions_and_roles(db: Session) -> dict[str, Role]:
    perms: dict[str, Permission] = {}
    for code in sorted(ALL_PERMISSIONS):
        perm, _ = get_or_create(
            db,
            Permission,
            defaults={"description": PERMISSION_DESCRIPTIONS.get(code, code)},
            code=code,
        )
        perms[code] = perm

    roles: dict[str, Role] = {}
    for role_name, codes in ROLE_PERMISSIONS.items():
        role, _ = get_or_create(
            db,
            Role,
            defaults={
                "description": ROLE_DESCRIPTIONS.get(role_name, f"{role_name} role")
            },
            name=str(role_name),
        )
        # Re-synced on every seed run, not just on creation: the role
        # catalogue is code-owned, so a matrix change in permissions.py must
        # reach an already-seeded database without a manual reset.
        role.description = ROLE_DESCRIPTIONS.get(role_name, role.description)
        role.permissions = [perms[c] for c in sorted(codes)]
        roles[str(role_name)] = role
    db.flush()

    # The permission catalogue is code-owned in both directions: a code
    # removed from permissions.py must also leave the table, or it lingers
    # as an orphan row that no role grants and nothing can ever satisfy.
    stale = (
        db.execute(select(Permission).where(Permission.code.notin_(ALL_PERMISSIONS)))
        .scalars()
        .all()
    )
    for perm in stale:
        perm.roles.clear()
        db.delete(perm)
    if stale:
        db.flush()
    return roles


DEMO_USERS = [
    # One login per role, so the whole model can be demonstrated by signing
    # in as each in turn: Admin sees everything, HR Manager sees the people
    # side, Payroll Manager sees the money side, User sees only
    # their own workspace.
    ("admin@peoplepay360.com", "Aarav Kapoor", RoleName.ADMIN),
    ("hr.manager@peoplepay360.com", "Meera Raghavan", RoleName.HR_MANAGER),
    ("payroll.manager@peoplepay360.com", "Divya Nair", RoleName.HR_PAYROLL_MANAGER),
    ("user@peoplepay360.com", "Rahul Patel", RoleName.USER),
    # Linked to employees[1] (Priya Shah) further down, so the account name
    # has to match - it read "Rahul Patel", the same as the account above,
    # which made the header greet this user by the wrong person's name.
    ("payroll.user@peoplepay360.com", "Priya Shah", RoleName.USER),
]
DEMO_PASSWORD = "Password123!"


def seed_users(db: Session, org: Organization, roles: dict[str, Role]) -> dict[str, User]:
    users: dict[str, User] = {}
    for email, name, role_name in DEMO_USERS:
        user, created = get_or_create(
            db,
            User,
            defaults={
                "organization_id": org.id,
                "full_name": name,
                "hashed_password": hash_password(DEMO_PASSWORD),
                "is_active": True,
            },
            email=email,
        )
        # Always re-synced, not only on creation: the role model is
        # code-owned, so re-running the seed after a matrix change must
        # correct an existing demo database rather than leave it on the
        # roles it was first created with.
        user.roles = [roles[str(role_name)]]
        users[email] = user
    db.flush()

    # The demo Users report to the HR Manager.
    #
    # They used to report to the HR Payroll Manager, which contradicted the
    # role split: leave approval is people-side, so TIMEOFF_APPROVE belongs to
    # the HR Manager and the Payroll Manager gets a 403 on the approvals queue.
    # With the old assignment their requests were routed to a manager who
    # could not act on them.
    manager = users.get("hr.manager@peoplepay360.com")
    for u_email in ("user@peoplepay360.com", "payroll.user@peoplepay360.com"):
        std_user = users.get(u_email)
        if manager is not None and std_user is not None:
            std_user.managed_by_id = manager.id

    # Peer managers and Admin report to nobody inside this app.
    for email in (
        "admin@peoplepay360.com",
        "hr.manager@peoplepay360.com",
        "payroll.manager@peoplepay360.com",
    ):
        account = users.get(email)
        if account is not None:
            account.managed_by_id = None
    db.flush()

    return users


# --------------------------------------------------------------------------
# Working schedules
# --------------------------------------------------------------------------


def seed_schedules(db: Session, org: Organization) -> dict[str, WorkingSchedule]:
    service = WorkingScheduleService(db, org.id)
    definitions = [
        ("STD-9-6", "Standard Day Shift", ScheduleType.FIXED, (0, 4), time(9, 30), time(18, 30), 60),
        ("FLEX-CORE", "Flexible Core Hours", ScheduleType.FLEXIBLE, (0, 4), time(10, 0), time(18, 0), 45),
        ("SHIFT-A", "Rotational Shift A", ScheduleType.SHIFT_BASED, (0, 5), time(6, 0), time(14, 0), 30),
        ("REMOTE-STD", "Remote Standard", ScheduleType.REMOTE, (0, 4), time(9, 0), time(18, 0), 60),
    ]
    schedules: dict[str, WorkingSchedule] = {}
    for code, name, stype, (first, last), start, end, brk in definitions:
        schedule, created = get_or_create(
            db,
            WorkingSchedule,
            defaults={
                "name": name,
                "schedule_type": str(stype),
                "description": f"{name} working pattern",
            },
            code=code,
            organization_id=org.id,
        )
        if created:
            for weekday in range(7):
                working = first <= weekday <= last
                schedule.days.append(
                    WorkingScheduleDay(
                        weekday=weekday,
                        is_working_day=working,
                        start_time=start if working else None,
                        end_time=end if working else None,
                        break_minutes=brk if working else 0,
                    )
                )
            db.flush()
        service.refresh_weekly_hours(schedule)
        schedules[code] = schedule
    db.flush()
    return schedules


# --------------------------------------------------------------------------
# Salary structure - the rules that actually drive payroll
# --------------------------------------------------------------------------


def seed_salary_structure(db: Session, org: Organization) -> SalaryStructure:
    structure, created = get_or_create(
        db,
        SalaryStructure,
        defaults={
            "name": "Regular Salary",
            "description": "Standard monthly salary structure for full-time staff.",
            "currency": "INR",
            "active": True,
        },
        code="REGULAR_SALARY",
        organization_id=org.id,
    )
    if not created and structure.rules:
        return structure

    rules = [
        # code, name, category, seq, type, amount, pct, base, formula, desc
        ("BASIC", "Basic Salary", RuleCategory.BASIC, 10, ComputationType.FORMULA,
         None, None, None, "monthly_wage * (worked_days / working_days)",
         "Contract wage pro-rated by payable days."),
        ("HRA", "House Rent Allowance", RuleCategory.ALLOWANCE, 20,
         ComputationType.PERCENTAGE, None, Decimal("40"), "basic", None,
         "40% of basic salary."),
        ("TRANSPORT", "Transport Allowance", RuleCategory.ALLOWANCE, 30,
         ComputationType.FIXED, Decimal("3000"), None, None, None,
         "Flat monthly transport allowance."),
        ("SPECIAL", "Special Allowance", RuleCategory.ALLOWANCE, 40,
         ComputationType.PERCENTAGE, None, Decimal("15"), "basic", None,
         "15% of basic salary."),
        ("GROSS", "Gross Salary", RuleCategory.GROSS, 50, ComputationType.FORMULA,
         None, None, None, "basic + hra + transport + special",
         "Sum of basic and all allowances."),
        ("PF", "Provident Fund", RuleCategory.DEDUCTION, 60, ComputationType.FORMULA,
         None, None, None, "min(basic * 0.12, 1800)",
         "12% of basic, capped at the statutory ceiling."),
        ("PT", "Professional Tax", RuleCategory.DEDUCTION, 70, ComputationType.FIXED,
         Decimal("200"), None, None, None, "State professional tax."),
        ("TDS", "Income Tax (TDS)", RuleCategory.DEDUCTION, 80, ComputationType.FORMULA,
         None, None, None, "max((gross - 75000) * 0.10, 0)",
         "10% on gross above the standard deduction."),
        ("NET", "Net Payable", RuleCategory.NET, 90, ComputationType.FORMULA,
         None, None, None, "gross - pf - pt - tds",
         "Gross salary minus all deductions."),
    ]

    for code, name, cat, seq, ctype, amount, pct, base, formula, desc in rules:
        structure.rules.append(
            SalaryRule(
                code=code,
                name=name,
                category=str(cat),
                sequence=seq,
                computation_type=str(ctype),
                amount=amount,
                percentage=pct,
                percentage_base=base,
                formula=formula,
                description=desc,
                taxable=cat in (RuleCategory.BASIC, RuleCategory.ALLOWANCE),
                contributes_to_gross=cat in (RuleCategory.BASIC, RuleCategory.ALLOWANCE),
                contributes_to_net=True,
            )
        )
    db.flush()
    return structure


# --------------------------------------------------------------------------
# Time off
# --------------------------------------------------------------------------


def seed_time_off_types(db: Session, org: Organization) -> dict[str, TimeOffType]:
    definitions = [
        ("PTO", "Paid Time Off", True, True, True, True),
        ("SICK", "Sick Leave", True, True, True, True),
        ("CASUAL", "Casual Leave", True, True, True, True),
        ("UNPAID", "Unpaid Leave", False, True, True, False),
    ]
    types: dict[str, TimeOffType] = {}
    for code, name, requires_alloc, requires_appr, payroll, is_paid in definitions:
        off_type, _ = get_or_create(
            db,
            TimeOffType,
            defaults={
                "name": name,
                "unit": str(TimeOffUnit.DAYS),
                "requires_allocation": requires_alloc,
                "requires_approval": requires_appr,
                "payroll_integration": payroll,
                "is_paid": is_paid,
                "active": True,
            },
            code=code,
            organization_id=org.id,
        )
        types[code] = off_type
    db.flush()
    return types


# --------------------------------------------------------------------------
# Employees, contracts, attendance, leave
# --------------------------------------------------------------------------


def _assign_managers(employees: list[Employee]) -> None:
    """Point each employee at the highest-paid peer in their department.

    Gives the org a real reporting line without inventing extra people. The
    department head reports to nobody, and terminated staff are skipped.
    """
    by_department: dict[str, list[Employee]] = {}
    for employee in employees:
        by_department.setdefault(employee.department, []).append(employee)

    wage_by_code = {f"EMP-{1001 + i}": p[4] for i, p in enumerate(PEOPLE)}

    for members in by_department.values():
        head = max(members, key=lambda e: wage_by_code.get(e.employee_code, 0))
        for member in members:
            if member is head:
                member.manager_id = None
            else:
                member.manager_id = head.id


def seed_employees(
    db: Session,
    org: Organization,
    schedules: dict[str, WorkingSchedule],
    structure: SalaryStructure,
    off_types: dict[str, TimeOffType],
    users: dict[str, User],
) -> list[Employee]:
    today = date.today()
    schedule_codes = list(schedules)
    employees: list[Employee] = []

    for index, (first, last, dept, position, wage) in enumerate(PEOPLE):
        code = f"EMP-{1001 + index}"
        email = f"{first.lower()}.{last.lower()}@peoplepay360.com"

        # Deliberate demo conditions:
        missing_bank = index == 4          # employee with missing bank details
        terminated = index == 8            # inactive employee
        hire_date = today - timedelta(days=400 + index * 37)

        # Ages spread 28-49, senior roles skewing older so the demographic
        # card stays consistent with job title and hire date.
        age = 28 + ((index * 7) % 22)
        birth_date = date(
            today.year - age,
            (index % 12) + 1,
            (index % 27) + 1,
        )
        locality, postal_code = LOCALITIES[index % len(LOCALITIES)]
        street_no = (index % 12) + 1
        address = (
            f"{(index % 40) + 1}, {street_no}{_ordinal_suffix(street_no)} "
            f"{STREET_TYPES[index % len(STREET_TYPES)]}, {locality}"
        )

        employee, created = get_or_create(
            db,
            Employee,
            defaults={
                "first_name": first,
                "last_name": last,
                "email": email,
                "phone": f"+91 98{random.randint(100000000, 999999999)}"[:16],
                "date_of_birth": birth_date,
                "gender": GENDERS[index],
                "hire_date": hire_date,
                "department": dept,
                "job_position": position,
                "employee_type": str(
                    EmployeeType.CONTRACT if index % 7 == 3 else EmployeeType.FULL_TIME
                ),
                "status": str(
                    EmployeeStatus.TERMINATED if terminated else EmployeeStatus.ACTIVE
                ),
                "termination_date": today - timedelta(days=30) if terminated else None,
                "address": address,
                "city": "Bengaluru",
                "state": "Karnataka",
                "country": "India",
                "postal_code": postal_code,
                "bank_name": None if missing_bank else "HDFC Bank",
                "bank_account_number": None if missing_bank else f"HDFC{5000000 + index}",
                "bank_account_holder": None if missing_bank else f"{first} {last}",
                "bank_identifier": None if missing_bank else "HDFC0001245",
                "tax_identifier": f"ABCDE{1000 + index}F",
                "working_schedule_id": schedules[
                    schedule_codes[index % len(schedule_codes)]
                ].id,
                "avatar_url": (
                    "https://images.unsplash.com/photo-"
                    f"{AVATAR_PHOTO_IDS[index % len(AVATAR_PHOTO_IDS)]}"
                    "?w=150&auto=format&fit=crop&q=80"
                ),
            },
            employee_code=code,
            organization_id=org.id,
        )
        employees.append(employee)

        if created:
            _seed_contracts_for(db, org, employee, structure, schedules, wage, index, today)

    _assign_managers(employees)

    # Link the demo HR Payroll User account to a real employee record so
    # its self-service screens (My Profile/My Payroll/My Time Off) have
    # real contract, attendance and payslip data to show - index 0 has
    # both a historical and current contract seeded (see
    # _seed_contracts_for) and clean bank details.
    # Link demo employee accounts without unique constraint conflict
    for emp in employees:
        emp.user_id = None
    db.flush()

    user_account = users.get("user@peoplepay360.com")
    if user_account is not None and len(employees) > 0:
        employees[0].user_id = user_account.id

    payroll_user_account = users.get("payroll.user@peoplepay360.com")
    if payroll_user_account is not None and len(employees) > 1:
        employees[1].user_id = payroll_user_account.id

    db.flush()
    return employees


def _seed_contracts_for(
    db: Session,
    org: Organization,
    employee: Employee,
    structure: SalaryStructure,
    schedules: dict[str, WorkingSchedule],
    wage: int,
    index: int,
    today: date,
) -> None:
    schedule_id = employee.working_schedule_id

    # Employee 0 gets a historical contract plus a current one (raise).
    if index == 0:
        db.add(
            Contract(
                organization_id=org.id,
                employee_id=employee.id,
                contract_number=f"CTR-{employee.employee_code}-01",
                start_date=employee.hire_date,
                end_date=today.replace(day=1) - timedelta(days=1),
                wage=Decimal(wage) * Decimal("0.75"),
                wage_type=str(WageType.MONTHLY),
                department=employee.department,
                job_position=employee.job_position,
                employment_type=employee.employee_type,
                salary_structure_id=structure.id,
                working_schedule_id=schedule_id,
                status=str(ContractStatus.EXPIRED),
                terms="Initial employment contract.",
            )
        )
        start = today.replace(day=1)
        number = f"CTR-{employee.employee_code}-02"
    else:
        start = employee.hire_date
        number = f"CTR-{employee.employee_code}-01"

    # Employee 2's contract expires soon (contract-attention demo case).
    end_date = today + timedelta(days=20) if index == 2 else None
    status = ContractStatus.ACTIVE
    if employee.status == str(EmployeeStatus.TERMINATED):
        status = ContractStatus.TERMINATED

    db.add(
        Contract(
            organization_id=org.id,
            employee_id=employee.id,
            contract_number=number,
            start_date=start,
            end_date=end_date,
            wage=Decimal(wage),
            wage_type=str(WageType.MONTHLY),
            department=employee.department,
            job_position=employee.job_position,
            employment_type=employee.employee_type,
            salary_structure_id=structure.id,
            working_schedule_id=schedule_id,
            status=str(status),
            terms="Standard employment agreement.",
        )
    )
    db.flush()


def seed_attendance_and_leave(
    db: Session,
    org: Organization,
    employees: list[Employee],
    off_types: dict[str, TimeOffType],
    users: dict[str, User],
) -> None:
    today = date.today()
    # Payroll is demonstrated on the LAST COMPLETED month: seeding only the
    # current partial month would pro-rate every salary down to a few days.
    period_start = _previous_month_start(today)
    period_end = _month_end(period_start)
    service = WorkingScheduleService(db, org.id)

    # Attendance is seeded across several months, not just the payroll month,
    # so the dashboard's monthly trend lines and the attendance-health KPI
    # have real history to plot rather than a single point.
    month_starts = _recent_month_starts(period_start, ATTENDANCE_MONTHS)

    for index, employee in enumerate(employees):
        if employee.status == str(EmployeeStatus.TERMINATED):
            continue

        existing = db.execute(
            select(Attendance).where(Attendance.employee_id == employee.id).limit(1)
        ).scalars().first()
        if existing is not None:
            continue

        schedule = employee.working_schedule
        for month_start in month_starts:
            month_finish = _month_end(month_start)
            # Never seed beyond today: future attendance would be nonsense
            # and would skew the current month's coverage figures.
            if month_finish > today:
                month_finish = today

            day = month_start
            while day <= month_finish:
                if day < employee.hire_date or not service.is_working_day(schedule, day):
                    day += timedelta(days=1)
                    continue

                expected = service.expected_hours_for_date(schedule, day)
                status = str(AttendanceStatus.PRESENT)
                check_in = time(9, 30)
                check_out: time | None = time(18, 30)
                worked = expected
                overtime = Decimal("0")

                # Deliberate demo conditions, spread so every attendance
                # state the dashboard reports on actually occurs.
                if index == 5 and day.day in (3, 4):
                    # Missing checkout - an exception needing HR correction.
                    status = str(AttendanceStatus.MISSING_CHECKOUT)
                    check_out = None
                    worked = Decimal("0")
                elif index == 6 and day.day % 5 == 0:
                    # Abnormal overtime - drives the overtime KPI/anomaly.
                    overtime = Decimal("2.5")
                    worked = expected + overtime
                    status = str(AttendanceStatus.OVERTIME)
                elif (index + day.day) % 17 == 0:
                    # Occasional late arrival.
                    status = str(AttendanceStatus.LATE)
                    check_in = time(10, 15)
                    worked = (expected - Decimal("0.75")).quantize(Decimal("0.01"))
                elif (index + day.day) % 23 == 0:
                    # Occasional unexplained absence.
                    status = str(AttendanceStatus.ABSENT)
                    check_in = None
                    check_out = None
                    worked = Decimal("0")

                db.add(
                    Attendance(
                        organization_id=org.id,
                        employee_id=employee.id,
                        date=day,
                        check_in=check_in,
                        check_out=check_out,
                        worked_hours=worked,
                        expected_hours=expected,
                        overtime_hours=overtime,
                        status=status,
                    )
                )
                day += timedelta(days=1)

        # Allocations for every leave type that needs one.
        for code, off_type in off_types.items():
            if not off_type.requires_allocation:
                continue
            allocated = {"PTO": 24, "SICK": 12, "CASUAL": 8}.get(code, 0)
            if allocated == 0:
                continue
            db.add(
                TimeOffAllocation(
                    employee_id=employee.id,
                    time_off_type_id=off_type.id,
                    allocated_amount=Decimal(allocated),
                    taken_amount=Decimal("0"),
                    validity_start=date(today.year, 1, 1),
                    validity_end=date(today.year, 12, 31),
                    status=str(AllocationStatus.CONFIRMED),
                )
            )
    db.flush()

    # A couple of realistic leave requests including an approved one that
    # actually consumes allocation.
    _seed_leave_requests(db, org, employees, off_types, period_start, users)


def _seed_leave_requests(
    db: Session,
    org: Organization,
    employees: list[Employee],
    off_types: dict[str, TimeOffType],
    period_start: date,
    users: dict[str, User],
) -> None:
    existing = db.execute(select(TimeOffRequest).limit(1)).scalars().first()
    if existing is not None:
        return

    active = [e for e in employees if e.status == str(EmployeeStatus.ACTIVE)]
    if len(active) < 4:
        return

    pto = off_types["PTO"]
    sick = off_types["SICK"]

    # Approved leave that consumes allocation.
    approved_emp = active[1]
    allocation = db.execute(
        select(TimeOffAllocation)
        .where(TimeOffAllocation.employee_id == approved_emp.id)
        .where(TimeOffAllocation.time_off_type_id == pto.id)
    ).scalars().first()

    start = period_start + timedelta(days=9)
    db.add(
        TimeOffRequest(
            employee_id=approved_emp.id,
            time_off_type_id=pto.id,
            allocation_id=allocation.id if allocation else None,
            start_date=start,
            end_date=start + timedelta(days=2),
            duration=Decimal("3"),
            reason="Family function.",
            status=str(TimeOffStatus.APPROVED),
            approved_at=utcnow(),
        )
    )
    if allocation is not None:
        allocation.taken_amount = Decimal(allocation.taken_amount) + Decimal("3")

    # Pending request awaiting approval.
    pending_emp = active[3]
    p_start = period_start + timedelta(days=18)
    db.add(
        TimeOffRequest(
            employee_id=pending_emp.id,
            time_off_type_id=sick.id,
            start_date=p_start,
            end_date=p_start,
            duration=Decimal("1"),
            reason="Medical appointment.",
            status=str(TimeOffStatus.SUBMITTED),
        )
    )

    # employees[0] is linked to the demo HR Payroll User account (see
    # seed_employees) - give that specific self-service login something
    # real to see: one pending request awaiting its manager's decision, and
    # one already-decided request with a matching mail already in its
    # inbox, so the My Time Off / mailbox screens aren't empty on first look.
    self_service_emp = employees[0]
    if self_service_emp.status == str(EmployeeStatus.ACTIVE):
        ss_pending_start = period_start + timedelta(days=24)
        db.add(
            TimeOffRequest(
                employee_id=self_service_emp.id,
                time_off_type_id=pto.id,
                start_date=ss_pending_start,
                end_date=ss_pending_start + timedelta(days=1),
                duration=Decimal("2"),
                reason="Long weekend trip.",
                status=str(TimeOffStatus.SUBMITTED),
            )
        )

        ss_allocation = db.execute(
            select(TimeOffAllocation)
            .where(TimeOffAllocation.employee_id == self_service_emp.id)
            .where(TimeOffAllocation.time_off_type_id == sick.id)
        ).scalars().first()
        ss_decided_start = period_start + timedelta(days=5)
        decided_request = TimeOffRequest(
            employee_id=self_service_emp.id,
            time_off_type_id=sick.id,
            allocation_id=ss_allocation.id if ss_allocation else None,
            start_date=ss_decided_start,
            end_date=ss_decided_start,
            duration=Decimal("1"),
            reason="Flu.",
            status=str(TimeOffStatus.APPROVED),
            approved_at=utcnow(),
        )
        db.add(decided_request)
        if ss_allocation is not None:
            ss_allocation.taken_amount = Decimal(ss_allocation.taken_amount) + Decimal("1")

        # Leave decisions are the HR Manager's call under the role split -
        # the Payroll Manager has no timeoff:approve - so the seeded
        # decision mail must come from the HR Manager to stay consistent
        # with what the app would actually produce.
        hr_manager = users.get("hr.manager@peoplepay360.com")
        payroll_user_account = users.get("payroll.user@peoplepay360.com")
        if hr_manager is not None and payroll_user_account is not None:
            db.flush()  # decided_request.id needed for the mail's back-reference
            subject, body = time_off_decision_mail(
                employee_full_name=self_service_emp.full_name,
                time_off_type_name=sick.name,
                start_date=ss_decided_start.isoformat(),
                end_date=ss_decided_start.isoformat(),
                approved=True,
                decided_by_name=hr_manager.full_name,
                rejection_reason=None,
            )
            MailService(db, org.id).send(
                recipient_user_id=payroll_user_account.id,
                sender_name=hr_manager.full_name,
                category="TIME_OFF_DECISION",
                subject=subject,
                body=body,
                related_entity_type="TimeOffRequest",
                related_entity_id=str(decided_request.id),
            )

    db.flush()


def _previous_month_start(day: date) -> date:
    """First day of the month before ``day``."""
    if day.month == 1:
        return date(day.year - 1, 12, 1)
    return date(day.year, day.month - 1, 1)


def _month_end(day: date) -> date:
    if day.month == 12:
        return date(day.year, 12, 31)
    return date(day.year, day.month + 1, 1) - timedelta(days=1)


def _recent_month_starts(latest_month_start: date, count: int) -> list[date]:
    """The first days of `count` consecutive months, oldest first, ending at
    `latest_month_start`."""
    months = [latest_month_start]
    for _ in range(count - 1):
        months.append(_previous_month_start(months[-1]))
    return sorted(months)


# --------------------------------------------------------------------------
# Payroll history
# --------------------------------------------------------------------------


def seed_payroll_history(
    db: Session,
    org: Organization,
    structure: SalaryStructure,
    users: dict[str, User],
) -> list[Payrun]:
    """Runs real payruns for the last few completed months.

    Everything here goes through PayrunService and the payroll engine - the
    same code path the app uses - so seeded payslips carry genuine
    rule-by-rule breakdowns and immutable snapshots. Nothing is fabricated:
    if the engine would refuse an employee (no contract for the period, no
    salary structure), they are legitimately skipped here too.

    The oldest runs are taken all the way to PAID so payment records and the
    net-salary trend exist; the most recent run is left COMPUTED so the demo
    has a live payrun to validate and pay on stage.
    """
    existing = db.execute(select(Payrun).limit(1)).scalars().first()
    if existing is not None:
        return []

    payroll_manager = users.get("payroll.manager@peoplepay360.com")
    actor_id = payroll_manager.id if payroll_manager else None

    today = date.today()
    latest_period_start = _previous_month_start(today)
    periods = _recent_month_starts(latest_period_start, PAYROLL_MONTHS)

    service = PayrunService(db, org.id)
    created: list[Payrun] = []

    for position, period_start in enumerate(periods):
        period_end = _month_end(period_start)
        is_latest = period_start == latest_period_start

        payrun = service.create(
            name=f"{period_start.strftime('%B %Y')} Payroll",
            salary_structure_id=structure.id,
            period_start=period_start,
            period_end=period_end,
            created_by=actor_id,
        )
        payrun, generated, _skipped = service.compute(payrun)
        if generated == 0:
            # No eligible employee for this period - leave the empty draft
            # out of the demo data rather than showing a hollow run.
            db.delete(payrun)
            db.flush()
            continue

        # The seed drives the services directly rather than the HTTP routers,
        # so the audit entries those routers would have written are recorded
        # here too - otherwise the audit screen would be empty for payroll
        # that demonstrably happened.
        audit = AuditService(db)
        audit.log(
            action="payrun.compute",
            user=payroll_manager,
            entity_type="Payrun",
            entity_id=str(payrun.id),
            new_values={"reference": payrun.reference, "payslips": generated},
            organization_id=org.id,
            note="Seeded demo data.",
        )

        if not is_latest:
            # Historical runs are finalized and paid, giving the dashboard a
            # real net-salary trend and the payments screen real rows.
            service.finalize(payrun, validated_by=actor_id)
            audit.log(
                action="payrun.validate",
                user=payroll_manager,
                entity_type="Payrun",
                entity_id=str(payrun.id),
                new_values={
                    "employee_count": payrun.employee_count,
                    "total_net": str(payrun.total_net),
                },
                organization_id=org.id,
                note="Seeded demo data.",
            )

            _payrun, payments = service.mark_paid(
                payrun,
                paid_by=actor_id,
                payment_date=period_end + timedelta(days=3),
                payment_method=PaymentMethod.BANK_TRANSFER,
                transaction_reference=f"NEFT{period_start.strftime('%Y%m')}{position:03d}",
            )
            audit.log(
                action="payrun.mark_paid",
                user=payroll_manager,
                entity_type="Payrun",
                entity_id=str(payrun.id),
                new_values={"payments_created": len(payments)},
                organization_id=org.id,
                note="Seeded demo data.",
            )

        created.append(payrun)
        db.flush()

    return created


# --------------------------------------------------------------------------


def seed_organization_entities(db: Session, org: Organization) -> None:
    departments = [
        ("Engineering", "ENG", "Core platform and software development", "Rahul Patel"),
        ("Product", "PROD", "Product management, UI/UX design and research", "Priya Shah"),
        ("Sales", "SALES", "Enterprise client acquisition and partnerships", "Amit Mehta"),
        ("Finance", "FIN", "Financial planning, accounting and compliance", "Neha Desai"),
        ("HR", "HR", "People operations, talent acquisition and culture", "Vikram Singh"),
        ("Operations", "OPS", "Supply chain, workplace facilities and IT support", "Ananya Iyer"),
    ]
    for name, code, desc, mgr in departments:
        dept, _ = get_or_create(
            db,
            Department,
            defaults={"code": code, "description": desc, "manager_name": mgr, "is_active": True},
            name=name,
            organization_id=org.id,
        )

    designations = [
        ("Senior Full Stack Engineer", "Engineering", "Senior", "Leads architecture and core systems"),
        ("Frontend Architect", "Engineering", "Lead", "Directs web performance and UI design system"),
        ("Backend Engineer II", "Engineering", "Mid-Level", "API microservices and database engines"),
        ("Product Manager", "Product", "Senior", "Owns product roadmap and user stories"),
        ("UI/UX Designer", "Product", "Mid-Level", "Designs user journeys and high-fidelity prototypes"),
        ("Enterprise Account Executive", "Sales", "Senior", "Drives B2B revenue and client contracts"),
        ("Senior Accountant", "Finance", "Senior", "Tax compliance, general ledger, audits"),
        ("Talent Acquisition Lead", "HR", "Lead", "Hiring pipelines, interviews and onboarding"),
        ("HR Business Partner", "HR", "Senior", "Employee relations and talent development"),
        ("Operations Analyst", "Operations", "Mid-Level", "Business process optimization"),
    ]
    for title, dept, level, desc in designations:
        get_or_create(
            db,
            Designation,
            defaults={"department": dept, "level": level, "description": desc, "is_active": True},
            title=title,
            organization_id=org.id,
        )

    locations = [
        ("Bengaluru Headquarters", "100 Feet Rd, Indiranagar", "Bengaluru", "Karnataka", "India", "560038", True),
        ("Mumbai Financial Hub", "Bandra Kurla Complex", "Mumbai", "Maharashtra", "India", "400051", False),
        ("Delhi Branch", "Connaught Place", "New Delhi", "Delhi", "India", "110001", False),
    ]
    for name, addr, city, state, country, pin, is_hq in locations:
        get_or_create(
            db,
            Location,
            defaults={"address": addr, "city": city, "state": state, "country": country, "postal_code": pin, "is_headquarters": is_hq},
            name=name,
            organization_id=org.id,
        )
    db.flush()


def seed_recruitment_and_onboarding(db: Session, org: Organization, employees: list[Employee]) -> None:
    jobs = [
        ("Senior React & Next.js Engineer", "Engineering", 2, "FULL_TIME", "Bengaluru HQ", "OPEN", "Build modern ERP web interfaces with React and TypeScript.", "5+ years React, Next.js, Tailwind, state management."),
        ("Lead Payroll Specialist", "Finance", 1, "FULL_TIME", "Bengaluru HQ", "OPEN", "Oversee statutory deductions, salary structures, tax filings.", "Comprehensive understanding of Indian payroll laws, PF, ESI, TDS."),
        ("Technical Recruiter", "HR", 1, "FULL_TIME", "Bengaluru HQ", "OPEN", "Source high-caliber engineering talent across India.", "3+ years technical recruiting experience."),
    ]
    created_jobs = []
    for title, dept, openings, emp_type, loc, st, desc, reqs in jobs:
        job, _ = get_or_create(
            db,
            RecruitmentJob,
            defaults={
                "department": dept,
                "openings": openings,
                "employment_type": emp_type,
                "location": loc,
                "status": st,
                "description": desc,
                "requirements": reqs,
            },
            title=title,
            organization_id=org.id,
        )
        created_jobs.append(job)

    if created_jobs:
        candidates = [
            (created_jobs[0].id, "Karthik Sundaram", "karthik.s@gmail.com", "+91 9876543210", "INTERVIEW", 6, 5, "Strong architecture experience with design systems."),
            (created_jobs[0].id, "Aishwarya Rao", "aishwarya.rao@outlook.com", "+91 9845123456", "SCREENING", 4, 4, "Impressive portfolio with Next.js and Tailwind."),
            (created_jobs[1].id, "Manoj Sharma", "manoj.sharma@yahoo.com", "+91 9811223344", "OFFER", 8, 5, "Former payroll lead at a top fintech firm."),
            (created_jobs[2].id, "Sunita Reddy", "sunita.reddy@gmail.com", "+91 9723456789", "APPLIED", 3, 3, "Experience recruiting in SaaS startups."),
        ]
        for j_id, name, email, phone, status_str, exp, rating, notes in candidates:
            get_or_create(
                db,
                Candidate,
                defaults={
                    "job_id": j_id,
                    "phone": phone,
                    "status": status_str,
                    "experience_years": exp,
                    "rating": rating,
                    "notes": notes,
                },
                email=email,
                full_name=name,
                organization_id=org.id,
            )

    # Onboarding tasks for the first 3 employees
    for emp in employees[:3]:
        tasks = [
            ("Verify Government Identification & PAN Card", "DOCUMENTATION", "HR Operations", True),
            ("Setup Workstation, VPN & Development Environment", "IT", "IT Support", True),
            ("Company Culture & Workplace Policy Briefing", "HR", "Meera Raghavan", False),
            ("Team Introduction & Sprint Planning Orientation", "TRAINING", "Rahul Patel", False),
        ]
        for title, cat, assigned, completed in tasks:
            get_or_create(
                db,
                OnboardingTask,
                defaults={
                    "category": cat,
                    "assigned_to": assigned,
                    "is_completed": completed,
                    "completed_at": utcnow() if completed else None,
                    "notes": "Standard onboarding milestone.",
                },
                title=title,
                employee_id=emp.id,
                organization_id=org.id,
            )
    db.flush()


def seed_documents_and_notifications(db: Session, org: Organization, employees: list[Employee], users: dict[str, User]) -> None:
    if employees:
        emp = employees[0]
        docs = [
            ("ID_PROOF", "Aadhaar_Card_Verified.pdf", "/docs/aadhaar.pdf", 512000, "VERIFIED"),
            ("CONTRACT", "Employment_Agreement_Signed.pdf", "/docs/contract.pdf", 1048576, "VERIFIED"),
            ("TAX_FORM", "Form_12BB_Investment_Declaration.pdf", "/docs/form12bb.pdf", 256000, "VERIFIED"),
        ]
        for doc_type, name, url, size_b, st in docs:
            get_or_create(
                db,
                EmployeeDocument,
                defaults={
                    "file_url": url,
                    "file_size_bytes": size_b,
                    "status": st,
                    "notes": "Verified by HR Operations during onboarding.",
                },
                document_name=name,
                document_type=doc_type,
                employee_id=emp.id,
                organization_id=org.id,
            )

    # Notifications for demo users
    user_target = users.get("user@peoplepay360.com") or users.get("payroll.user@peoplepay360.com")
    if user_target:
        notifications = [
            ("Payslip Available", "Your payslip for the recent pay cycle has been generated and is ready for download.", "PAYROLL", "/user/payroll/payslips"),
            ("Time Off Approved", "Your leave request for Casual Leave has been approved by your manager.", "LEAVE", "/user/leave/requests"),
            ("Quarterly Company All-Hands", "Join the executive team this Friday at 4 PM for the Q3 town hall.", "ALERT", "/user/dashboard"),
        ]
        for title, msg, n_type, link in notifications:
            get_or_create(
                db,
                Notification,
                defaults={"message": msg, "notification_type": n_type, "link_url": link, "is_read": False},
                title=title,
                user_id=user_target.id,
                organization_id=org.id,
            )
    db.flush()


def run() -> None:
    db = SessionLocal()
    try:
        print("Seeding PeoplePay360...")
        org = seed_organization(db)
        print(f"  organization: {org.name} ({org.slug})")

        seed_organization_entities(db, org)
        print("  organization entities: departments, designations, locations")

        roles = seed_permissions_and_roles(db)
        print(f"  roles/permissions: {len(roles)} roles")

        users = seed_users(db, org, roles)
        print(f"  users: {len(users)}")

        schedules = seed_schedules(db, org)
        print(f"  working schedules: {len(schedules)}")

        structure = seed_salary_structure(db, org)
        print(f"  salary structure: {structure.code} ({len(structure.rules)} rules)")

        off_types = seed_time_off_types(db, org)
        print(f"  time off types: {len(off_types)}")

        employees = seed_employees(db, org, schedules, structure, off_types, users)
        print(f"  employees: {len(employees)}")

        seed_attendance_and_leave(db, org, employees, off_types, users)
        print("  attendance, allocations and leave requests seeded")

        seed_recruitment_and_onboarding(db, org, employees)
        print("  recruitment jobs, candidates and onboarding tasks seeded")

        seed_documents_and_notifications(db, org, employees, users)
        print("  employee documents and user notifications seeded")

        payruns = seed_payroll_history(db, org, structure, users)
        if payruns:
            payslip_count = sum(len(p.payslips) for p in payruns)
            print(
                f"  payroll history: {len(payruns)} payrun(s), "
                f"{payslip_count} payslip(s) computed by the engine"
            )
        else:
            print("  payroll history: already present, skipped")

        db.commit()
        print("\nSeed complete.")
        print(f"  Demo login password for all accounts: {DEMO_PASSWORD}")
        for email, name, role in DEMO_USERS:
            print(f"    {role:<20} {email}")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    run()
