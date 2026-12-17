"""Golden data for the TypeScript payroll engine, produced by the OLD Python engine.
Builds 500 payslip scenarios and 4,000 formulas (seed 20261216) and writes the two JSON files.

Run with the old app's virtualenv (it imports the old backend package):

    ..\\PeoplePay360\\backend\\.venv\\Scripts\\python.exe packages/payroll/golden/generate.py

Writes `payslips.json` and `formulas.json` next to this file. The scenarios are generated from a
fixed seed, so re-running gives the same files unless the old engine changes. The TypeScript tests
(`src/golden.test.ts`) feed the same inputs to the new engine and require identical results, to
the paisa.
"""

from __future__ import annotations

import json
import os
import random
import sys
from datetime import date, time, timedelta
from decimal import Decimal
from pathlib import Path

OLD_BACKEND = Path(
    os.environ.get("OLD_BACKEND", r"C:\Users\patel\Desktop\PeoplePay360\backend")
)
sys.path.insert(0, str(OLD_BACKEND))
os.environ.setdefault("APP_TIMEZONE", "local")
os.environ.setdefault("SYNC_ROLES_ON_STARTUP", "false")
os.environ.setdefault("FRONTEND_DIST", "off")

from sqlalchemy import create_engine, event  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

import app.models  # noqa: E402,F401  (registers tables)
from app.core.database import Base  # noqa: E402
from app.core.exceptions import AppException  # noqa: E402
from app.engines.context import ContextBuilder  # noqa: E402
from app.engines.formula import evaluate_formula  # noqa: E402
from app.models.auth import Organization  # noqa: E402
from app.models.hr import (  # noqa: E402
    Attendance,
    Contract,
    Employee,
    TimeOffRequest,
    TimeOffType,
    WorkingSchedule,
    WorkingScheduleDay,
)
from app.models.payroll import SalaryRule, SalaryStructure  # noqa: E402
from app.services.payslip_service import PayslipService  # noqa: E402
from app.services.schedule_service import WorkingScheduleService  # noqa: E402

OUT = Path(__file__).resolve().parent
SEED = 20261216
rng = random.Random(SEED)


def iso(d: date | None) -> str | None:
    return d.isoformat() if d else None


def hms(t: time | None) -> str | None:
    return t.strftime("%H:%M:%S") if t else None


# --------------------------------------------------------------------------- schedules

def day(weekday: int, start: str | None, end: str | None, brk: int) -> dict:
    return {
        "weekday": weekday,
        "isWorkingDay": start is not None,
        "startTime": f"{start}:00" if start else None,
        "endTime": f"{end}:00" if end else None,
        "breakMinutes": brk,
    }


SCHEDULES: dict[str, list[dict] | None] = {
    "MON_FRI": [day(d, "09:30", "18:30", 60) if d < 5 else day(d, None, None, 0) for d in range(7)],
    "MON_SAT_ODD": [day(d, "09:00", "17:45", 37) if d < 6 else day(d, None, None, 0) for d in range(7)],
    "FOUR_DAY": [day(d, "08:00", "19:00", 45) if d < 4 else day(d, None, None, 0) for d in range(7)],
    "WEEKEND": [day(d, "10:00", "16:20", 13) if d >= 5 else day(d, None, None, 0) for d in range(7)],
    # No working day at all: the engine falls back to Mon-Fri for day counts.
    "NO_DAYS": [day(d, None, None, 0) for d in range(7)],
    "NONE": None,
}

# --------------------------------------------------------------------------- structures

def rule(code, cat, seq, ctype, amount=None, pct=None, base=None, formula=None,
         active=True, gross=None, name=None):
    return {
        "code": code,
        "name": name or code.title(),
        "category": cat,
        "sequence": seq,
        "computationType": ctype,
        "amount": amount,
        "percentage": pct,
        "percentageBase": base,
        "formula": formula,
        "active": active,
        "contributesToGross": cat in ("BASIC", "ALLOWANCE") if gross is None else gross,
    }


STRUCTURES: dict[str, list[dict]] = {
    # The old seed's demo structure.
    "REGULAR": [
        rule("BASIC", "BASIC", 10, "FORMULA", formula="monthly_wage * (worked_days / working_days)"),
        rule("HRA", "ALLOWANCE", 20, "PERCENTAGE", pct="40", base="basic"),
        rule("TRANSPORT", "ALLOWANCE", 30, "FIXED", amount="3000"),
        rule("SPECIAL", "ALLOWANCE", 40, "PERCENTAGE", pct="15", base="basic"),
        rule("GROSS", "GROSS", 50, "FORMULA", formula="basic + hra + transport + special"),
        rule("PF", "DEDUCTION", 60, "FORMULA", formula="min(basic * 0.12, 1800)"),
        rule("PT", "DEDUCTION", 70, "FIXED", amount="200"),
        rule("TDS", "DEDUCTION", 80, "FORMULA", formula="max((gross - 75000) * 0.10, 0)"),
        rule("NET", "NET", 90, "FORMULA", formula="gross - pf - pt - tds"),
    ],
    # The old tests' fixture structure.
    "FIXTURE": [
        rule("BASIC", "BASIC", 10, "FORMULA", formula="monthly_wage * (worked_days / working_days)"),
        rule("HRA", "ALLOWANCE", 20, "PERCENTAGE", pct="40", base="basic"),
        rule("TRANSPORT", "ALLOWANCE", 30, "FIXED", amount="3000"),
        rule("GROSS", "GROSS", 40, "FORMULA", formula="basic + hra + transport"),
        rule("PF", "DEDUCTION", 50, "FORMULA", formula="min(basic * 0.12, 1800)"),
        rule("NET", "NET", 60, "FORMULA", formula="gross - pf"),
    ],
    # Rounding, functions, odd percentages, clamps, contributions, no GROSS/NET lines.
    "EXOTIC": [
        rule("BASIC", "BASIC", 10, "FORMULA", formula="round(monthly_wage * attendance_ratio, 2)"),
        rule("DA", "ALLOWANCE", 20, "PERCENTAGE", pct="12.345", base="basic"),
        rule("HRA", "ALLOWANCE", 30, "PERCENTAGE", pct="33.333", base="monthly_wage", gross=False),
        rule("OT", "ALLOWANCE", 40, "FORMULA",
             formula="monthly_wage / max(working_days, 1) / 8 * overtime_hours * 1.5"),
        rule("SHIFT", "ALLOWANCE", 50, "FORMULA",
             formula="250 * present_days if present_days > 20 else 100.5 * present_days"),
        rule("BONUS", "ALLOWANCE", 60, "FORMULA", formula="contract_wage // 7 % 1000"),
        rule("MISC", "ALLOWANCE", 65, "FORMULA", gross=False,
             formula="abs(-1.005) + round(2.675, 2) + round(-2.5) + 7 % -3 + -7 // 2 + 2 ** 0.5"),
        rule("OLDX", "ALLOWANCE", 66, "FIXED", amount="999", active=False),
        rule("REF", "ALLOWANCE", 67, "FORMULA", formula="oldx + 1 if oldx == 0 else 0"),
        rule("PF", "DEDUCTION", 70, "FORMULA", formula="min(basic * 0.12, 1800)"),
        rule("ESI", "DEDUCTION", 80, "FORMULA", formula="(gross * 0.0075) if gross <= 21000 else 0"),
        rule("SURTAX", "DEDUCTION", 90, "FORMULA", formula="(gross - 900000) * 0.1"),
        rule("LOP", "DEDUCTION", 100, "FORMULA",
             formula="unpaid_leave_days * monthly_wage / working_days if working_days > 0 else 0"),
        rule("EPF_ER", "CONTRIBUTION", 110, "PERCENTAGE", pct="3.67", base="basic"),
        rule("LWF", "DEDUCTION", 120, "FIXED", amount="12.5"),
        rule("CAPPED", "DEDUCTION", 130, "FORMULA", formula="min(total_deductions, 0.01 * gross)"),
    ],
    # Equal sequences, percentage of a ratio, NET present, GROSS referencing an inactive rule,
    # rules without contributes_to_gross, a negative NET.
    "EDGE": [
        rule("BASIC", "BASIC", 10, "PERCENTAGE", pct="100", base="monthly_wage"),
        rule("A1", "ALLOWANCE", 20, "FIXED", amount="100.01"),
        rule("A2", "ALLOWANCE", 20, "FIXED", amount="200.02", gross=False),
        rule("RATIO", "ALLOWANCE", 25, "PERCENTAGE", pct="0.125", base="attendance_ratio"),
        rule("GONE", "ALLOWANCE", 26, "FIXED", amount="5", active=False),
        rule("GROSS", "GROSS", 30, "FORMULA", formula="basic + a1 + a2 + gone + ratio"),
        rule("ADV", "DEDUCTION", 40, "FORMULA", formula="gross * 1.05 if worked_days < 3 else 10"),
        rule("NET", "NET", 50, "FORMULA", formula="gross - total_deductions"),
    ],
    # Failure parity: each fails in its own way.
    "BAD_FIXED": [rule("BASIC", "BASIC", 10, "FIXED", amount=None)],
    "BAD_BASE": [rule("BASIC", "BASIC", 10, "PERCENTAGE", pct="10", base="nope")],
    "BAD_VAR": [rule("BASIC", "BASIC", 10, "FORMULA", formula="monthly_wage * bonus_factor")],
    "BAD_DIV": [rule("BASIC", "BASIC", 10, "FORMULA", formula="monthly_wage / absent_days")],
    "EMPTY": [rule("BASIC", "BASIC", 10, "FIXED", amount="1", active=False)],
}

TIME_OFF_TYPES = {
    "PTO": {"unit": "DAYS", "isPaid": True},
    "SICK": {"unit": "DAYS", "isPaid": True},
    "UNPAID": {"unit": "DAYS", "isPaid": False},
    "PERMISSION": {"unit": "HOURS", "isPaid": False},
}

# --------------------------------------------------------------------------- database

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)


@event.listens_for(engine, "connect")
def _fk_on(conn, _record):
    cur = conn.cursor()
    cur.execute("PRAGMA foreign_keys=ON")
    cur.close()


Base.metadata.create_all(engine)
db = sessionmaker(bind=engine, expire_on_commit=False)()

org = Organization(name="Golden Co.", slug="golden-co", is_active=True)
db.add(org)
db.flush()


def parse_time(text: str | None) -> time | None:
    return time.fromisoformat(text) if text else None


schedule_rows: dict[str, WorkingSchedule | None] = {}
for code, days in SCHEDULES.items():
    if days is None:
        schedule_rows[code] = None
        continue
    ws = WorkingSchedule(organization_id=org.id, name=code, code=code, schedule_type="FIXED")
    for d in days:
        ws.days.append(
            WorkingScheduleDay(
                weekday=d["weekday"],
                is_working_day=d["isWorkingDay"],
                start_time=parse_time(d["startTime"]),
                end_time=parse_time(d["endTime"]),
                break_minutes=d["breakMinutes"],
            )
        )
    ws.weekly_hours = WorkingScheduleService.compute_weekly_hours(ws.days)
    db.add(ws)
    schedule_rows[code] = ws

structure_rows: dict[str, SalaryStructure] = {}
for code, rules in STRUCTURES.items():
    s = SalaryStructure(organization_id=org.id, name=code, code=code, currency="INR", active=True)
    for r in rules:
        s.rules.append(
            SalaryRule(
                code=r["code"], name=r["name"], category=r["category"], sequence=r["sequence"],
                computation_type=r["computationType"],
                amount=Decimal(r["amount"]) if r["amount"] is not None else None,
                percentage=Decimal(r["percentage"]) if r["percentage"] is not None else None,
                percentage_base=r["percentageBase"], formula=r["formula"], active=r["active"],
                contributes_to_gross=r["contributesToGross"],
            )
        )
    db.add(s)
    structure_rows[code] = s

type_rows: dict[str, TimeOffType] = {}
for code, t in TIME_OFF_TYPES.items():
    row = TimeOffType(
        organization_id=org.id, name=code, code=code, unit=t["unit"], requires_allocation=False,
        requires_approval=True, payroll_integration=True, is_paid=t["isPaid"], active=True,
    )
    db.add(row)
    type_rows[code] = row
db.commit()

# --------------------------------------------------------------------------- scenarios

def money(lo: int, hi: int) -> str:
    """A random rupee amount with paise, e.g. "43217.89"."""
    return f"{rng.randint(lo, hi)}.{rng.randint(0, 99):02d}"


def random_period() -> tuple[date, date]:
    if rng.random() < 0.85:
        year = rng.choice([2024, 2025, 2026])
        month = rng.randint(1, 12)
        start = date(year, month, 1)
        end = (date(year + (month == 12), month % 12 + 1, 1)) - timedelta(days=1)
        return start, end
    start = date(2025, 1, 1) + timedelta(days=rng.randint(0, 600))
    return start, start + timedelta(days=rng.randint(6, 44))


def wage() -> tuple[str, str]:
    kind = rng.choices(["MONTHLY", "ANNUAL", "DAILY", "HOURLY"], [50, 20, 15, 15])[0]
    if kind == "MONTHLY":
        return kind, money(8000, 250000)
    if kind == "ANNUAL":
        return kind, money(100000, 3000000)
    if kind == "DAILY":
        return kind, money(300, 5000)
    return kind, money(50, 800)


def contracts_for(kind: str, ps: date, pe: date, structure: str) -> tuple[list[dict], dict]:
    """Contract rows plus employee date overrides for a contract situation."""
    mid = ps + timedelta(days=rng.randint(1, max((pe - ps).days - 1, 1)))
    wt, wv = wage()
    base = {"wageType": wt, "wage": wv, "structure": structure}
    emp: dict = {"hireDate": iso(ps - timedelta(days=400)), "terminationDate": None}
    if kind == "single":
        return [{**base, "startDate": iso(ps - timedelta(days=200)), "endDate": None, "status": "ACTIVE"}], emp
    if kind == "joiner":
        emp["hireDate"] = iso(mid)
        return [{**base, "startDate": iso(mid), "endDate": None, "status": "ACTIVE"}], emp
    if kind == "late_hire":
        # Contract covers the period but the hire date is later still.
        emp["hireDate"] = iso(mid)
        return [{**base, "startDate": iso(ps - timedelta(days=30)), "endDate": None, "status": "ACTIVE"}], emp
    if kind == "leaver":
        emp["terminationDate"] = iso(mid)
        return [{**base, "startDate": iso(ps - timedelta(days=300)), "endDate": iso(mid), "status": "TERMINATED"}], emp
    if kind == "renewal":
        wt2, wv2 = wage()
        return [
            {**base, "startDate": iso(ps - timedelta(days=365)), "endDate": iso(mid), "status": "EXPIRED"},
            {"wageType": wt2, "wage": wv2, "structure": structure,
             "startDate": iso(mid + timedelta(days=1)), "endDate": None, "status": "ACTIVE"},
        ], emp
    if kind == "renewal_gap":
        gap_end = min(mid + timedelta(days=rng.randint(2, 8)), pe)
        return [
            {**base, "startDate": iso(ps - timedelta(days=365)), "endDate": iso(mid), "status": "EXPIRED"},
            {**base, "startDate": iso(gap_end), "endDate": None, "status": "ACTIVE"},
        ], emp
    if kind == "with_draft":
        return [
            {**base, "startDate": iso(ps - timedelta(days=100)), "endDate": None, "status": "ACTIVE"},
            {**base, "startDate": iso(mid), "endDate": None, "status": "DRAFT"},
            {**base, "startDate": iso(ps), "endDate": iso(pe), "status": "CANCELLED"},
        ], emp
    if kind == "concurrent":
        return [
            {**base, "startDate": iso(ps - timedelta(days=100)), "endDate": None, "status": "ACTIVE"},
            {**base, "startDate": iso(mid), "endDate": None, "status": "ACTIVE"},
        ], emp
    if kind == "none":
        return [{**base, "startDate": iso(ps - timedelta(days=300)), "endDate": iso(ps - timedelta(days=1)), "status": "EXPIRED"}], emp
    if kind == "future_hire":
        emp["hireDate"] = iso(pe + timedelta(days=3))
        return [{**base, "startDate": iso(ps - timedelta(days=10)), "endDate": None, "status": "ACTIVE"}], emp
    raise ValueError(kind)


def attendance_for(ps: date, pe: date, schedule: WorkingSchedule | None) -> list[dict]:
    rows: list[dict] = []
    d = ps - timedelta(days=3)  # a few rows outside the period, which must be ignored
    while d <= pe + timedelta(days=3):
        working = WorkingScheduleService.is_working_day(schedule, d)
        if (working and rng.random() < 0.85) or (not working and rng.random() < 0.05):
            status = rng.choices(
                ["PRESENT", "LATE", "ABSENT", "HALF_DAY", "OVERTIME", "MISSING_CHECKOUT", "CORRECTED"],
                [60, 8, 8, 8, 6, 5, 5],
            )[0]
            worked = f"{rng.randint(0, 11)}.{rng.randint(0, 99):02d}"
            overtime = f"{rng.randint(0, 3)}.{rng.choice([0, 25, 50, 75]):02d}" if status == "OVERTIME" else "0.00"
            check_in = "09:3%d:00" % rng.randint(0, 9) if status != "ABSENT" else None
            check_out = None if status == "MISSING_CHECKOUT" or (check_in and rng.random() < 0.04) else (
                "18:%02d:00" % rng.randint(0, 59) if check_in else None
            )
            archived = rng.random() < 0.05
            rows.append({
                "date": iso(d), "status": status, "checkIn": check_in, "checkOut": check_out,
                "workedHours": worked if status != "ABSENT" else "0.00", "overtimeHours": overtime,
                "isArchived": archived,
            })
            if archived and rng.random() < 0.5:
                # A live replacement for the archived row on the same date.
                rows.append({**rows[-1], "status": "PRESENT", "isArchived": False, "workedHours": "8.00"})
        d += timedelta(days=1)
    return rows


def leave_for(ps: date, pe: date, schedule: WorkingSchedule | None) -> list[dict]:
    rows = []
    for _ in range(rng.choice([0, 0, 1, 1, 2, 3])):
        start = ps + timedelta(days=rng.randint(-10, (pe - ps).days + 5))
        end = start + timedelta(days=rng.choice([0, 0, 1, 2, 4, 6, 11]))
        type_code = rng.choices(list(TIME_OFF_TYPES), [40, 20, 30, 10])[0]
        if TIME_OFF_TYPES[type_code]["unit"] == "HOURS":
            duration = f"{rng.randint(1, 16)}.{rng.choice([0, 50]):02d}"
        else:
            working = WorkingScheduleService.working_days_in_period(schedule, start, end)
            duration = "0.50" if working == 1 and rng.random() < 0.3 else f"{working}.00"
        status = rng.choices(["APPROVED", "SUBMITTED", "REFUSED", "CANCELLED"], [80, 8, 6, 6])[0]
        rows.append({
            "typeCode": type_code, "unit": TIME_OFF_TYPES[type_code]["unit"],
            "isPaid": TIME_OFF_TYPES[type_code]["isPaid"], "startDate": iso(start), "endDate": iso(end),
            "duration": duration, "status": status,
        })
    return rows


CONTRACT_KINDS = (
    ["single"] * 40 + ["joiner"] * 8 + ["late_hire"] * 4 + ["leaver"] * 8 + ["renewal"] * 8
    + ["renewal_gap"] * 5 + ["with_draft"] * 4 + ["concurrent"] * 2 + ["none"] * 2 + ["future_hire"] * 2
)
GOOD_STRUCTURES = ["REGULAR"] * 3 + ["FIXTURE"] * 2 + ["EXOTIC"] * 4 + ["EDGE"] * 2
BAD_STRUCTURES = ["BAD_FIXED", "BAD_BASE", "BAD_VAR", "BAD_DIV", "EMPTY"]


def line_dict(line) -> dict:
    return {
        "code": line.code, "category": line.category, "sequence": line.sequence,
        "computationType": line.computation_type,
        "amount": str(line.amount),
        "baseAmount": None if line.base_amount is None else str(line.base_amount),
        "percentage": None if line.percentage is None else str(line.percentage),
        "explanation": line.explanation,
    }


def run_scenario(index: int) -> dict:
    ps, pe = random_period()
    structure = rng.choice(BAD_STRUCTURES) if rng.random() < 0.06 else rng.choice(GOOD_STRUCTURES)
    kind = rng.choice(CONTRACT_KINDS)
    contract_specs, emp_dates = contracts_for(kind, ps, pe, structure)
    schedule_code = rng.choices(list(SCHEDULES), [45, 20, 10, 5, 5, 15])[0]
    on_contract = rng.random() < 0.8
    schedule = schedule_rows[schedule_code]
    has_bank = rng.random() < 0.9

    employee = Employee(
        organization_id=org.id, employee_code=f"G{index:04d}", first_name="Golden",
        last_name=f"Person {index}", email=f"golden{index}@example.com",
        hire_date=date.fromisoformat(emp_dates["hireDate"]),
        termination_date=date.fromisoformat(emp_dates["terminationDate"]) if emp_dates["terminationDate"] else None,
        department="Engineering", job_position="Engineer", employee_type="FULL_TIME", status="ACTIVE",
        bank_account_number="ACC123" if has_bank else None, bank_identifier="IFSC0001" if has_bank else None,
        working_schedule_id=None if on_contract or schedule is None else schedule.id,
    )
    db.add(employee)
    db.flush()

    for n, c in enumerate(contract_specs):
        c["number"] = f"G{index:04d}-C{n}"
        db.add(Contract(
            organization_id=org.id, employee_id=employee.id, contract_number=c["number"],
            start_date=date.fromisoformat(c["startDate"]),
            end_date=date.fromisoformat(c["endDate"]) if c["endDate"] else None,
            wage=Decimal(c["wage"]), wage_type=c["wageType"], employment_type="FULL_TIME",
            salary_structure_id=structure_rows[c["structure"]].id,
            working_schedule_id=schedule.id if on_contract and schedule is not None else None,
            status=c["status"],
        ))

    attendance = attendance_for(ps, pe, schedule) if rng.random() < 0.7 else []
    for a in attendance:
        db.add(Attendance(
            organization_id=org.id, employee_id=employee.id, date=date.fromisoformat(a["date"]),
            check_in=parse_time(a["checkIn"]), check_out=parse_time(a["checkOut"]),
            worked_hours=Decimal(a["workedHours"]), expected_hours=Decimal("8"),
            overtime_hours=Decimal(a["overtimeHours"]), status=a["status"], is_archived=a["isArchived"],
        ))
    leave = leave_for(ps, pe, schedule)
    for lv in leave:
        db.add(TimeOffRequest(
            employee_id=employee.id, time_off_type_id=type_rows[lv["typeCode"]].id,
            start_date=date.fromisoformat(lv["startDate"]), end_date=date.fromisoformat(lv["endDate"]),
            duration=Decimal(lv["duration"]), status=lv["status"],
        ))
    db.commit()

    scenario = {
        "name": f"#{index} {kind} {structure} {schedule_code}{'' if on_contract else ' (employee schedule)'}",
        "periodStart": iso(ps), "periodEnd": iso(pe),
        "schedule": schedule_code, "scheduleOnContract": on_contract,
        "employee": {**emp_dates, "hasBankDetails": has_bank, "code": employee.employee_code,
                     "name": employee.full_name},
        "contracts": contract_specs, "attendance": attendance, "leave": leave,
    }

    service = PayslipService(db, org.id)
    try:
        result, contract, _structure = service.calculate(employee, ps, pe)
    except AppException as exc:
        scenario["error"] = {"code": exc.code, "message": exc.message}
        return scenario
    ctx = ContextBuilder(db).build(employee, contract, ps, pe)
    summary = result.context_summary
    scenario["expected"] = {
        "contractNumber": contract.contract_number,
        "lines": [line_dict(line) for line in result.lines],
        "totals": {k: str(getattr(result, k)) for k in ("basic", "gross", "total_allowances", "total_deductions", "net")},
        "warnings": result.warnings,
        "workingDays": summary["working_days"], "workedDays": summary["worked_days"],
        "monthlyWage": summary["monthly_wage"], "attendanceRatio": str(ctx.attendance_ratio),
        "attendance": {k: v for k, v in summary["attendance"].items()},
        "leave": summary["leave"],
        "weeklyHours": None if schedule is None else str(schedule.weekly_hours),
    }
    return scenario


# --------------------------------------------------------------------------- formulas

FORMULA_VARS = {
    "basic": "52345.67", "gross": "81234.50", "working_days": "22", "worked_days": "19.50",
    "attendance_ratio": "0.8864", "overtime_hours": "7.25", "zero": "0", "neg": "-1250.75",
    "tiny": "0.0001", "third": "0.3333333333333333333333333333", "big": "98765432109876.54",
}

CURATED = [
    "basic * 0.12", "min(basic * 0.12, 1800)", "max((gross - 75000) * 0.10, 0)",
    "round(2.675, 2)", "round(-2.675, 2)", "round(2.5)", "round(-2.5)", "round(1234.5, -1)",
    "round(1250, -2)", "round(-1250, -2)", "round(basic, 7)", "round(basic, -7)", "round(basic, 2.9)",
    "round(basic, -6)", "round(big * big, 2)", "round(third, 6)",
    "7 // 2", "-7 // 2", "7 // -2", "-7.5 // 2", "7 % 3", "-7 % 3", "7 % -3", "-7.5 % 2", "5 % 0",
    "5 // 0", "1 / 0", "0 / 0", "0 ** 0", "0 ** -1", "0 ** 2", "(-8) ** 0.5", "(-8) ** 3",
    "2 ** 0.5", "2 ** -2", "2 ** 3 ** 2", "-2 ** 2", "(-2) ** 2", "2 ** 101", "2 ** -101",
    "10 ** 100", "(10 ** 100) ** 100", "((10 ** 100) ** 100) ** 100",
    "1 < 2 < 3", "3 > 2 > 2", "1 == 1.0", "1 != 1", "not 0", "not 1 == 2", "not basic",
    "1 and 0", "2 or 0", "0 or 0", "basic > 0 and gross > 0", "zero != 0 and 100 / zero > 1",
    "zero == 0 or 100 / zero > 1", "1 if zero else 2", "1 if basic else 1 / zero",
    "x if y else z if w else v", "basic if 0 else gross if 0 else 7",
    "True + 1", "False * 5", "None", "'text'", "\"text\"", "1j", "0x10 + 0o10 + 0b10", "1_000 * 2",
    "1.", ".5", "1e3", "1E-2", "1e400", "01", "00", "0.1 + 0.2", "1.1 * 3", "0.1234567890123456789",
    "123456789012345678901234567890 + 1", "-123456789012345678901234567890 * 1",
    "-third", "abs(-third)", "abs(neg)", "abs(1, 2)", "min(1)", "max()", "min(3, 1, 2)", "max(neg, zero)",
    "foo(1)", "basic(1)", "min(a=1, b=2)", "min(*basic)", "basic.real", "basic[0]", "[1]", "(1, 2)",
    "()", "1, 2", "lambda: 1", "1 in 2", "1 is 1", "~1", "1 & 2", "1 | 2", "1 ^ 2", "1 << 2", "1 = 2",
    "unknown_var + 1", "min", "(1)(2)", "f(1)(2)", "basic +", "(basic", "basic)", "", "   ",
    " basic", "basic ", "basic\n", "(basic\n + 1)", "basic +\n 1", "1if 1 else 2",
    "working_days / worked_days", "big * big * big", "big ** 3", "third * 3", "third + third + third",
    "tiny ** 7", "tiny ** 100", "1 / 3 * 3", "2 / 3", "basic / 7", "basic // 7", "basic % 7",
    "gross * 0.0075", "worked_days / working_days * basic", "basic * (worked_days / working_days)",
    "round(basic * 0.12, 0)", "round(0.5)", "round(1.5)", "round(-0.5)", "round(0.125, 2)",
    "round(0.135, 2)", "round(-0.125, 2)",
]


def render(node_depth: int) -> str:
    """A random expression; parenthesised most of the time so precedence varies."""
    def atom() -> str:
        r = rng.random()
        if r < 0.45:
            return rng.choice(list(FORMULA_VARS))
        if r < 0.9:
            return rng.choice(["0", "1", "2", "3", "7", "10", "12", "100", "0.5", "0.12", "1.5",
                               "0.0075", "3.675", "1e2", "2.5", "1800", "75000", "0.333"])
        return rng.choice(["True", "False"])

    def expr(depth: int) -> str:
        if depth <= 0 or rng.random() < 0.25:
            return atom()
        kind = rng.choices(
            ["bin", "pow", "neg", "cmp", "bool", "if", "call", "not"], [40, 4, 8, 10, 8, 8, 18, 4]
        )[0]
        wrap = (lambda s: f"({s})") if rng.random() < 0.7 else (lambda s: s)
        if kind == "bin":
            op = rng.choice(["+", "-", "*", "/", "//", "%"])
            return wrap(f"{expr(depth - 1)} {op} {expr(depth - 1)}")
        if kind == "pow":
            return wrap(f"{expr(depth - 1)} ** {rng.choice(['2', '3', '0.5', '-1', '-2', '1.5', '0'])}")
        if kind == "neg":
            return f"-{expr(depth - 1)}"
        if kind == "cmp":
            ops = rng.sample(["<", "<=", ">", ">=", "==", "!="], rng.choice([1, 1, 2]))
            parts = [expr(depth - 1)]
            for op in ops:
                parts += [op, expr(depth - 1)]
            return wrap(" ".join(parts))
        if kind == "bool":
            return wrap(f"{expr(depth - 1)} {rng.choice(['and', 'or'])} {expr(depth - 1)}")
        if kind == "if":
            return wrap(f"{expr(depth - 1)} if {expr(depth - 1)} else {expr(depth - 1)}")
        if kind == "not":
            return wrap(f"not {expr(depth - 1)}")
        fn = rng.choice(["min", "max", "abs", "round", "round"])
        if fn in ("min", "max"):
            return f"{fn}({', '.join(expr(depth - 1) for _ in range(rng.choice([2, 2, 3])))})"
        if fn == "abs":
            return f"abs({expr(depth - 1)})"
        if rng.random() < 0.3:
            return f"round({expr(depth - 1)})"
        return f"round({expr(depth - 1)}, {rng.choice(['0', '1', '2', '3', '4', '-1', '-2', '-3'])})"

    return expr(node_depth)


def evaluate(formula: str) -> dict:
    variables = {k: Decimal(v) for k, v in FORMULA_VARS.items()}
    try:
        return {"formula": formula, "result": str(evaluate_formula(formula, variables))}
    except AppException as exc:
        return {"formula": formula, "error": {"code": exc.code, "message": exc.message}}
    except Exception as exc:  # the old evaluator crashing (a 500 in the old app)
        return {"formula": formula, "error": {"code": "CRASH", "message": type(exc).__name__}}


def main() -> None:
    payslips = [run_scenario(i) for i in range(1, 501)]
    formulas = [evaluate(f) for f in CURATED]
    seen = set(CURATED)
    while len(formulas) < 4000:
        f = render(rng.randint(1, 4))
        if f in seen or len(f) > 500:
            continue
        seen.add(f)
        formulas.append(evaluate(f))

    (OUT / "payslips.json").write_text(
        json.dumps({"seed": SEED, "schedules": SCHEDULES, "structures": STRUCTURES,
                    "timeOffTypes": TIME_OFF_TYPES, "scenarios": payslips}, separators=(",", ":")),
        encoding="utf-8",
    )
    (OUT / "formulas.json").write_text(
        json.dumps({"seed": SEED, "variables": FORMULA_VARS, "cases": formulas}, indent=0),
        encoding="utf-8",
    )
    ok = sum(1 for s in payslips if "expected" in s)
    print(f"payslips: {len(payslips)} ({ok} computed, {len(payslips) - ok} errors); formulas: {len(formulas)}")


if __name__ == "__main__":
    main()
