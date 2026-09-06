"""Core HR models: employees, contracts, working schedules, attendance, time off."""

from __future__ import annotations

import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import GUID, Base, TZDateTime
from app.models.base import (
    ArchivableMixin,
    OrgScopedMixin,
    TimestampMixin,
    UUIDMixin,
)
from app.models.enums import (
    AllocationStatus,
    AttendanceStatus,
    ContractStatus,
    EmployeeStatus,
    EmployeeType,
    ScheduleType,
    TimeOffStatus,
    TimeOffUnit,
    WageType,
)

if TYPE_CHECKING:
    from app.models.auth import User
    from app.models.payroll import Payslip, SalaryStructure


class WorkingSchedule(OrgScopedMixin, ArchivableMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "working_schedules"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_schedule_org_code"),
    )

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    code: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    schedule_type: Mapped[str] = mapped_column(
        String(30), default=ScheduleType.FIXED, nullable=False
    )
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata", nullable=False)
    # Derived from the day rows by WorkingScheduleService - never trusted from input.
    weekly_hours: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)

    days: Mapped[list["WorkingScheduleDay"]] = relationship(
        back_populates="working_schedule",
        cascade="all, delete-orphan",
        order_by="WorkingScheduleDay.weekday",
        lazy="selectin",
    )
    employees: Mapped[list["Employee"]] = relationship(back_populates="working_schedule")
    contracts: Mapped[list["Contract"]] = relationship(back_populates="working_schedule")


class WorkingScheduleDay(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "working_schedule_days"
    __table_args__ = (
        UniqueConstraint("working_schedule_id", "weekday", name="uq_schedule_weekday"),
        CheckConstraint("weekday >= 0 AND weekday <= 6", name="ck_weekday_range"),
        CheckConstraint("break_minutes >= 0", name="ck_break_non_negative"),
    )

    working_schedule_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("working_schedules.id", ondelete="CASCADE"), nullable=False
    )
    # 0 = Monday ... 6 = Sunday
    weekday: Mapped[int] = mapped_column(Integer, nullable=False)
    is_working_day: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    start_time: Mapped[time | None] = mapped_column(Time)
    end_time: Mapped[time | None] = mapped_column(Time)
    break_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    working_schedule: Mapped[WorkingSchedule] = relationship(back_populates="days")


class Employee(OrgScopedMixin, ArchivableMixin, UUIDMixin, TimestampMixin, Base):
    """The central HR record every other domain hangs off."""

    __tablename__ = "employees"
    __table_args__ = (
        Index("ix_employee_dept_status", "department", "status"),
        UniqueConstraint("organization_id", "employee_code", name="uq_employee_org_code"),
        UniqueConstraint("organization_id", "email", name="uq_employee_org_email"),
    )

    employee_code: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(100), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    phone: Mapped[str | None] = mapped_column(String(40))
    date_of_birth: Mapped[date | None] = mapped_column(Date)
    gender: Mapped[str | None] = mapped_column(String(20))

    hire_date: Mapped[date] = mapped_column(Date, nullable=False)
    termination_date: Mapped[date | None] = mapped_column(Date)

    department: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    job_position: Mapped[str] = mapped_column(String(150), nullable=False)
    employee_type: Mapped[str] = mapped_column(
        String(30), default=EmployeeType.FULL_TIME, nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(30), default=EmployeeStatus.ACTIVE, nullable=False, index=True
    )

    manager_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="SET NULL")
    )

    address: Mapped[str | None] = mapped_column(String(255))
    city: Mapped[str | None] = mapped_column(String(100))
    state: Mapped[str | None] = mapped_column(String(100))
    country: Mapped[str | None] = mapped_column(String(100))
    postal_code: Mapped[str | None] = mapped_column(String(20))

    bank_name: Mapped[str | None] = mapped_column(String(150))
    bank_account_number: Mapped[str | None] = mapped_column(String(64))
    bank_account_holder: Mapped[str | None] = mapped_column(String(200))
    bank_identifier: Mapped[str | None] = mapped_column(String(40))  # IFSC / SWIFT
    tax_identifier: Mapped[str | None] = mapped_column(String(40))  # PAN etc.

    avatar_url: Mapped[str | None] = mapped_column(String(500))

    working_schedule_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("working_schedules.id", ondelete="SET NULL")
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), unique=True
    )

    manager: Mapped["Employee | None"] = relationship(
        remote_side="Employee.id", back_populates="direct_reports"
    )
    direct_reports: Mapped[list["Employee"]] = relationship(back_populates="manager")
    working_schedule: Mapped[WorkingSchedule | None] = relationship(
        back_populates="employees"
    )
    # Explicit foreign_keys: this model has two FKs to users (user_id and
    # ArchivableMixin.archived_by), so the join must name the one that
    # actually links an employee to their login.
    user: Mapped["User | None"] = relationship(
        back_populates="employee", foreign_keys=[user_id]
    )

    contracts: Mapped[list["Contract"]] = relationship(
        back_populates="employee", cascade="all, delete-orphan"
    )
    attendance_records: Mapped[list["Attendance"]] = relationship(
        back_populates="employee", cascade="all, delete-orphan"
    )
    time_off_requests: Mapped[list["TimeOffRequest"]] = relationship(
        back_populates="employee", cascade="all, delete-orphan"
    )
    time_off_allocations: Mapped[list["TimeOffAllocation"]] = relationship(
        back_populates="employee", cascade="all, delete-orphan"
    )
    payslips: Mapped[list["Payslip"]] = relationship(back_populates="employee")

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()

    @property
    def has_bank_details(self) -> bool:
        return bool(self.bank_account_number and self.bank_identifier)


class Contract(OrgScopedMixin, ArchivableMixin, UUIDMixin, TimestampMixin, Base):
    """Period-scoped employment terms. Employees may have many over time."""

    __tablename__ = "contracts"
    __table_args__ = (
        Index("ix_contract_employee_dates", "employee_id", "start_date", "end_date"),
        CheckConstraint("wage >= 0", name="ck_contract_wage_non_negative"),
        UniqueConstraint("organization_id", "contract_number", name="uq_contract_org_number"),
    )

    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    contract_number: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    # NULL end_date means open-ended.
    end_date: Mapped[date | None] = mapped_column(Date)

    wage: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    wage_type: Mapped[str] = mapped_column(
        String(20), default=WageType.MONTHLY, nullable=False
    )

    department: Mapped[str | None] = mapped_column(String(100))
    job_position: Mapped[str | None] = mapped_column(String(150))
    employment_type: Mapped[str] = mapped_column(
        String(30), default=EmployeeType.FULL_TIME, nullable=False
    )

    salary_structure_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("salary_structures.id", ondelete="SET NULL")
    )
    working_schedule_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("working_schedules.id", ondelete="SET NULL")
    )

    status: Mapped[str] = mapped_column(
        String(30), default=ContractStatus.DRAFT, nullable=False, index=True
    )
    terms: Mapped[str | None] = mapped_column(Text)

    employee: Mapped[Employee] = relationship(back_populates="contracts")
    salary_structure: Mapped["SalaryStructure | None"] = relationship(
        back_populates="contracts"
    )
    working_schedule: Mapped[WorkingSchedule | None] = relationship(
        back_populates="contracts"
    )

    def covers(self, period_start: date, period_end: date) -> bool:
        """True when this contract overlaps the given period at all."""
        if self.start_date > period_end:
            return False
        if self.end_date is not None and self.end_date < period_start:
            return False
        return True


class Attendance(OrgScopedMixin, ArchivableMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "attendance"
    __table_args__ = (
        UniqueConstraint("employee_id", "date", name="uq_attendance_employee_date"),
        Index("ix_attendance_date", "date"),
    )

    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    date: Mapped[date] = mapped_column(Date, nullable=False)
    check_in: Mapped[time | None] = mapped_column(Time)
    check_out: Mapped[time | None] = mapped_column(Time)

    worked_hours: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    expected_hours: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    overtime_hours: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )

    status: Mapped[str] = mapped_column(
        String(30), default=AttendanceStatus.PRESENT, nullable=False, index=True
    )

    correction_reason: Mapped[str | None] = mapped_column(Text)
    corrected_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL")
    )
    corrected_at: Mapped[datetime | None] = mapped_column(TZDateTime())

    employee: Mapped[Employee] = relationship(back_populates="attendance_records")


class TimeOffType(OrgScopedMixin, ArchivableMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "time_off_types"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_timeofftype_org_code"),
    )

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    code: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    unit: Mapped[str] = mapped_column(String(20), default=TimeOffUnit.DAYS, nullable=False)
    requires_allocation: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    requires_approval: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # When True the leave is unpaid and reduces payroll worked days.
    payroll_integration: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_paid: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    allow_negative_balance: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)

    allocations: Mapped[list["TimeOffAllocation"]] = relationship(
        back_populates="time_off_type"
    )
    requests: Mapped[list["TimeOffRequest"]] = relationship(back_populates="time_off_type")


class TimeOffAllocation(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "time_off_allocations"
    __table_args__ = (
        CheckConstraint("allocated_amount >= 0", name="ck_allocated_non_negative"),
        Index("ix_allocation_employee_type", "employee_id", "time_off_type_id"),
    )

    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False
    )
    time_off_type_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("time_off_types.id", ondelete="CASCADE"), nullable=False
    )

    allocated_amount: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    taken_amount: Mapped[Decimal] = mapped_column(
        Numeric(8, 2), default=Decimal("0"), nullable=False
    )

    validity_start: Mapped[date] = mapped_column(Date, nullable=False)
    validity_end: Mapped[date | None] = mapped_column(Date)

    status: Mapped[str] = mapped_column(
        String(30), default=AllocationStatus.CONFIRMED, nullable=False
    )
    approved_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL")
    )
    approved_at: Mapped[datetime | None] = mapped_column(TZDateTime())
    notes: Mapped[str | None] = mapped_column(Text)

    employee: Mapped[Employee] = relationship(back_populates="time_off_allocations")
    time_off_type: Mapped[TimeOffType] = relationship(back_populates="allocations")

    @property
    def remaining_amount(self) -> Decimal:
        """Derived, never stored - prevents drift between taken and remaining.

        Quantized to match the 2-decimal scale of the stored amounts, so the
        API renders all three consistently (12.00, not 12).
        """
        return (
            Decimal(self.allocated_amount) - Decimal(self.taken_amount)
        ).quantize(Decimal("0.01"))

    def covers(self, day: date) -> bool:
        if day < self.validity_start:
            return False
        if self.validity_end is not None and day > self.validity_end:
            return False
        return True


class TimeOffRequest(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "time_off_requests"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="ck_timeoff_date_order"),
        Index("ix_timeoff_employee_dates", "employee_id", "start_date", "end_date"),
    )

    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    time_off_type_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("time_off_types.id", ondelete="RESTRICT"), nullable=False
    )
    allocation_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("time_off_allocations.id", ondelete="SET NULL")
    )

    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    # Computed from the working schedule, not trusted from the client.
    duration: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)

    reason: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(
        String(30), default=TimeOffStatus.DRAFT, nullable=False, index=True
    )

    approved_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL")
    )
    approved_at: Mapped[datetime | None] = mapped_column(TZDateTime())
    rejection_reason: Mapped[str | None] = mapped_column(Text)

    employee: Mapped[Employee] = relationship(back_populates="time_off_requests")
    time_off_type: Mapped[TimeOffType] = relationship(back_populates="requests")
    allocation: Mapped[TimeOffAllocation | None] = relationship()
