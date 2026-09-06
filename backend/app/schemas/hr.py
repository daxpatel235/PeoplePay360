"""HR schemas: employees, contracts, schedules, attendance, time off."""

from __future__ import annotations

import uuid
from datetime import date, datetime, time
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.enums import (
    AttendanceStatus,
    ContractStatus,
    EmployeeStatus,
    EmployeeType,
    ScheduleType,
    TimeOffStatus,
    TimeOffUnit,
    WageType,
)

# Re-exported for routers that import every request shape from this module;
# the definitions live in app.schemas.common because payroll uses them too.
from app.schemas.common import (  # noqa: F401
    ArchiveRequest,
    DuplicateRequest,
    SetActiveRequest,
)


# --------------------------------------------------------------------------
# Working schedules
# --------------------------------------------------------------------------


class WorkingScheduleDayBase(BaseModel):
    weekday: int = Field(ge=0, le=6, description="0 = Monday ... 6 = Sunday")
    is_working_day: bool = True
    start_time: time | None = None
    end_time: time | None = None
    break_minutes: int = Field(0, ge=0)


class WorkingScheduleDayRead(WorkingScheduleDayBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID


class WorkingScheduleCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    code: str = Field(min_length=1, max_length=50)
    schedule_type: ScheduleType = ScheduleType.FIXED
    timezone: str = "Asia/Kolkata"
    description: str | None = None
    active: bool = True
    days: list[WorkingScheduleDayBase]

    @field_validator("days")
    @classmethod
    def _unique_weekdays(cls, days: list[WorkingScheduleDayBase]):
        seen = {d.weekday for d in days}
        if len(seen) != len(days):
            raise ValueError("Duplicate weekday entries are not allowed.")
        return days


class WorkingScheduleUpdate(BaseModel):
    name: str | None = None
    schedule_type: ScheduleType | None = None
    timezone: str | None = None
    description: str | None = None
    active: bool | None = None
    days: list[WorkingScheduleDayBase] | None = None


class WorkingScheduleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    code: str
    schedule_type: str
    timezone: str
    weekly_hours: Decimal
    active: bool
    description: str | None = None
    days: list[WorkingScheduleDayRead] = []


# --------------------------------------------------------------------------
# Employees
# --------------------------------------------------------------------------


class EmployeeBase(BaseModel):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    phone: str | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    hire_date: date
    termination_date: date | None = None
    department: str = Field(min_length=1, max_length=100)
    job_position: str = Field(min_length=1, max_length=150)
    employee_type: EmployeeType = EmployeeType.FULL_TIME
    status: EmployeeStatus = EmployeeStatus.ACTIVE
    manager_id: uuid.UUID | None = None
    address: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    postal_code: str | None = None
    bank_name: str | None = None
    bank_account_number: str | None = None
    bank_account_holder: str | None = None
    bank_identifier: str | None = None
    tax_identifier: str | None = None
    avatar_url: str | None = None
    working_schedule_id: uuid.UUID | None = None


class EmployeeCreate(EmployeeBase):
    employee_code: str | None = Field(
        None, description="Auto-generated when omitted."
    )


class EmployeeUpdate(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    email: EmailStr | None = None
    phone: str | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    hire_date: date | None = None
    termination_date: date | None = None
    department: str | None = None
    job_position: str | None = None
    employee_type: EmployeeType | None = None
    status: EmployeeStatus | None = None
    manager_id: uuid.UUID | None = None
    address: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    postal_code: str | None = None
    bank_name: str | None = None
    bank_account_number: str | None = None
    bank_account_holder: str | None = None
    bank_identifier: str | None = None
    tax_identifier: str | None = None
    avatar_url: str | None = None
    working_schedule_id: uuid.UUID | None = None


class OwnProfileUpdate(BaseModel):
    """Self-service edit: contact/personal fields only. Employment fields
    (department, job position, status, employee type, hire/termination
    date) and bank/tax details stay HR-controlled - see
    app.core.permissions.P.OWN_PROFILE_UPDATE."""

    phone: str | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    address: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    postal_code: str | None = None


class EmployeeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_code: str
    first_name: str
    last_name: str
    full_name: str
    email: EmailStr
    phone: str | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    hire_date: date
    termination_date: date | None = None
    department: str
    job_position: str
    employee_type: str
    status: str
    manager_id: uuid.UUID | None = None
    address: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    postal_code: str | None = None
    bank_name: str | None = None
    bank_account_number: str | None = None
    bank_account_holder: str | None = None
    bank_identifier: str | None = None
    tax_identifier: str | None = None
    avatar_url: str | None = None
    working_schedule_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None
    has_bank_details: bool
    is_archived: bool = False
    archived_at: datetime | None = None
    archive_reason: str | None = None
    created_at: datetime
    updated_at: datetime


# --------------------------------------------------------------------------
# Employee lifecycle actions
#
# This API has no employee DELETE - see app.routers.employees. These are the
# reversible transitions that replace it.
# --------------------------------------------------------------------------


class EmployeeArchiveRequest(ArchiveRequest):
    pass


class EmployeeTerminateRequest(BaseModel):
    termination_date: date | None = Field(
        None, description="Effective date; defaults to today. Any active "
        "contract is closed on this date."
    )
    reason: str | None = Field(None, max_length=255)


class EmployeeStatusRequest(BaseModel):
    status: EmployeeStatus = Field(
        description="ACTIVE, ON_LEAVE or INACTIVE. TERMINATED is not "
        "settable here - use /terminate, which also closes contracts."
    )


# --------------------------------------------------------------------------
# Contracts
# --------------------------------------------------------------------------


class ContractTerminateRequest(BaseModel):
    end_date: date | None = Field(
        None, description="Effective end date; defaults to today."
    )
    reason: str | None = Field(None, max_length=255)


class ContractBase(BaseModel):
    employee_id: uuid.UUID
    start_date: date
    end_date: date | None = None
    wage: Decimal = Field(ge=0)
    wage_type: WageType = WageType.MONTHLY
    department: str | None = None
    job_position: str | None = None
    employment_type: EmployeeType = EmployeeType.FULL_TIME
    salary_structure_id: uuid.UUID | None = None
    working_schedule_id: uuid.UUID | None = None
    status: ContractStatus = ContractStatus.DRAFT
    terms: str | None = None

    @field_validator("end_date")
    @classmethod
    def _end_after_start(cls, end, info):
        start = info.data.get("start_date")
        if end and start and end < start:
            raise ValueError("end_date must be on or after start_date.")
        return end


class ContractCreate(ContractBase):
    contract_number: str | None = None


class ContractUpdate(BaseModel):
    start_date: date | None = None
    end_date: date | None = None
    wage: Decimal | None = None
    wage_type: WageType | None = None
    department: str | None = None
    job_position: str | None = None
    employment_type: EmployeeType | None = None
    salary_structure_id: uuid.UUID | None = None
    working_schedule_id: uuid.UUID | None = None
    status: ContractStatus | None = None
    terms: str | None = None


class ContractRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    contract_number: str
    start_date: date
    end_date: date | None = None
    wage: Decimal
    wage_type: str
    department: str | None = None
    job_position: str | None = None
    employment_type: str
    salary_structure_id: uuid.UUID | None = None
    working_schedule_id: uuid.UUID | None = None
    status: str
    terms: str | None = None
    is_archived: bool = False
    archived_at: datetime | None = None
    archive_reason: str | None = None
    created_at: datetime
    updated_at: datetime


# --------------------------------------------------------------------------
# Attendance
# --------------------------------------------------------------------------


class AttendanceCreate(BaseModel):
    employee_id: uuid.UUID
    date: date
    check_in: time | None = None
    check_out: time | None = None
    status: AttendanceStatus | None = None


class AttendanceUpdate(BaseModel):
    check_in: time | None = None
    check_out: time | None = None
    status: AttendanceStatus | None = None
    correction_reason: str | None = Field(
        None, description="Required when correcting an existing record."
    )


class AttendanceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    date: date
    check_in: time | None = None
    check_out: time | None = None
    worked_hours: Decimal
    expected_hours: Decimal
    overtime_hours: Decimal
    status: str
    correction_reason: str | None = None
    corrected_at: datetime | None = None
    is_archived: bool = False
    archived_at: datetime | None = None
    archive_reason: str | None = None


# --------------------------------------------------------------------------
# Time off
# --------------------------------------------------------------------------


class TimeOffTypeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    code: str = Field(min_length=1, max_length=40)
    unit: TimeOffUnit = TimeOffUnit.DAYS
    requires_allocation: bool = True
    requires_approval: bool = True
    payroll_integration: bool = True
    is_paid: bool = True
    allow_negative_balance: bool = False
    active: bool = True
    description: str | None = None


class TimeOffTypeUpdate(BaseModel):
    name: str | None = None
    unit: TimeOffUnit | None = None
    requires_allocation: bool | None = None
    requires_approval: bool | None = None
    payroll_integration: bool | None = None
    is_paid: bool | None = None
    allow_negative_balance: bool | None = None
    active: bool | None = None
    description: str | None = None


class TimeOffTypeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    code: str
    unit: str
    requires_allocation: bool
    requires_approval: bool
    payroll_integration: bool
    is_paid: bool
    allow_negative_balance: bool
    active: bool
    description: str | None = None
    is_archived: bool = False
    archived_at: datetime | None = None
    archive_reason: str | None = None


class TimeOffAllocationCreate(BaseModel):
    employee_id: uuid.UUID
    time_off_type_id: uuid.UUID
    allocated_amount: Decimal = Field(ge=0)
    validity_start: date
    validity_end: date | None = None
    notes: str | None = None


class TimeOffAllocationUpdate(BaseModel):
    """`taken_amount` is intentionally absent: it is the consumed side of the
    balance and moves only when a leave request is approved."""

    allocated_amount: Decimal | None = Field(None, ge=0)
    validity_start: date | None = None
    validity_end: date | None = None
    status: str | None = None
    notes: str | None = None


class TimeOffAllocationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    time_off_type_id: uuid.UUID
    allocated_amount: Decimal
    taken_amount: Decimal
    remaining_amount: Decimal
    validity_start: date
    validity_end: date | None = None
    status: str


class TimeOffRequestCreate(BaseModel):
    employee_id: uuid.UUID
    time_off_type_id: uuid.UUID
    start_date: date
    end_date: date
    reason: str | None = None

    @field_validator("end_date")
    @classmethod
    def _end_after_start(cls, end, info):
        start = info.data.get("start_date")
        if start and end < start:
            raise ValueError("end_date must be on or after start_date.")
        return end


class TimeOffDecision(BaseModel):
    reason: str | None = Field(None, description="Required when refusing.")


class TimeOffRequestRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    employee_id: uuid.UUID
    time_off_type_id: uuid.UUID
    allocation_id: uuid.UUID | None = None
    start_date: date
    end_date: date
    duration: Decimal
    reason: str | None = None
    status: str
    approved_at: datetime | None = None
    rejection_reason: str | None = None
