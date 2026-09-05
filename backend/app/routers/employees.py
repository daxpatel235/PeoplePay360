"""Employee endpoints, including the 360-degree overview."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.dependencies import (
    CurrentOrgId,
    CurrentUser,
    DbSession,
    assert_can_access_employee,
    require_permission,
)
from app.core.permissions import P
from app.schemas.common import Envelope, Page
from app.schemas.hr import (
    ContractRead,
    EmployeeCreate,
    EmployeeRead,
    EmployeeUpdate,
)
from app.services.audit_service import AuditService
from app.services.employee_service import EmployeeService

router = APIRouter(prefix="/employees", tags=["Employees"])


@router.get(
    "",
    response_model=Envelope[Page[EmployeeRead]],
    summary="List employees",
    description=(
        "Paginated employee directory with search, filtering and sorting. "
        "Supports `search`, `department`, `status`, `employee_type`, `sort_by` "
        "and `sort_order`."
    ),
)
def list_employees(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.EMPLOYEE_READ))],
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    search: str | None = None,
    department: str | None = None,
    status_filter: str | None = Query(None, alias="status"),
    employee_type: str | None = None,
    sort_by: str | None = None,
    sort_order: str = Query("asc", pattern="^(asc|desc)$"),
):
    items, total = EmployeeService(db, org_id).list(
        page=page,
        page_size=page_size,
        search=search,
        department=department,
        status=status_filter,
        employee_type=employee_type,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return Envelope(
        data=Page.build(
            [EmployeeRead.model_validate(e) for e in items], total, page, page_size
        )
    )


@router.post(
    "",
    response_model=Envelope[EmployeeRead],
    status_code=status.HTTP_201_CREATED,
    summary="Create an employee",
    description="Creates an employee record. `employee_code` is generated when omitted.",
    responses={409: {"description": "Email or employee code already in use"}},
)
def create_employee(
    payload: EmployeeCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.EMPLOYEE_CREATE))],
):
    service = EmployeeService(db, org_id)
    employee = service.create(payload.model_dump(exclude_unset=True))
    AuditService(db).log(
        action="employee.create",
        user=user,
        entity_type="Employee",
        entity_id=str(employee.id),
        new_values={"employee_code": employee.employee_code, "email": employee.email},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=EmployeeRead.model_validate(employee), message="Employee created."
    )


@router.get(
    "/{employee_id}",
    response_model=Envelope[EmployeeRead],
    summary="Get an employee",
    description="Employees may only read their own record; HR roles may read any.",
    responses={403: {"description": "Not permitted"}, 404: {"description": "Not found"}},
)
def get_employee(employee_id: uuid.UUID, db: DbSession, org_id: CurrentOrgId, user: CurrentUser):
    assert_can_access_employee(user, employee_id)
    employee = EmployeeService(db, org_id).get(employee_id)
    return Envelope(data=EmployeeRead.model_validate(employee))


@router.patch(
    "/{employee_id}",
    response_model=Envelope[EmployeeRead],
    summary="Update an employee",
)
def update_employee(
    employee_id: uuid.UUID,
    payload: EmployeeUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.EMPLOYEE_UPDATE))],
):
    service = EmployeeService(db, org_id)
    employee = service.get(employee_id)
    before = {
        "department": employee.department,
        "job_position": employee.job_position,
        "status": employee.status,
    }
    service.update(employee, payload.model_dump(exclude_unset=True))
    AuditService(db).log(
        action="employee.update",
        user=user,
        entity_type="Employee",
        entity_id=str(employee.id),
        old_values=before,
        new_values=payload.model_dump(exclude_unset=True),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(
        data=EmployeeRead.model_validate(employee), message="Employee updated."
    )


@router.delete(
    "/{employee_id}",
    summary="Delete an employee",
    description=(
        "Refuses deletion when payroll history exists; terminate the employee instead."
    ),
    responses={409: {"description": "Employee has payroll history"}},
)
def delete_employee(
    employee_id: uuid.UUID,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.EMPLOYEE_DELETE))],
):
    service = EmployeeService(db, org_id)
    employee = service.get(employee_id)
    code = employee.employee_code
    service.delete(employee)
    AuditService(db).log(
        action="employee.delete",
        user=user,
        entity_type="Employee",
        entity_id=str(employee_id),
        old_values={"employee_code": code},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return {"message": f"Employee {code} deleted."}


@router.get(
    "/{employee_id}/overview",
    response_model=Envelope[dict],
    summary="Employee 360 overview",
    description=(
        "Aggregated profile data for the employee detail screen: active contract, "
        "contract count, attendance summary, time off and allocation summaries, "
        "payroll summary, latest payslip and outstanding warnings - in one request."
    ),
)
def employee_overview(
    employee_id: uuid.UUID, db: DbSession, org_id: CurrentOrgId, user: CurrentUser
):
    assert_can_access_employee(user, employee_id)
    service = EmployeeService(db, org_id)
    employee = service.get(employee_id)
    overview = service.overview(employee)

    latest = overview["latest_payslip"]
    active_contract = overview["active_contract"]
    return Envelope(
        data={
            "employee": EmployeeRead.model_validate(employee).model_dump(mode="json"),
            "active_contract": (
                ContractRead.model_validate(active_contract).model_dump(mode="json")
                if active_contract
                else None
            ),
            "contracts_count": overview["contracts_count"],
            "attendance_summary": overview["attendance_summary"],
            "time_off_summary": overview["time_off_summary"],
            "allocation_summary": overview["allocation_summary"],
            "payroll_summary": overview["payroll_summary"],
            "latest_payslip": (
                {
                    "id": str(latest.id),
                    "reference": latest.reference,
                    "period_start": latest.period_start.isoformat(),
                    "period_end": latest.period_end.isoformat(),
                    "gross_salary": str(latest.gross_salary),
                    "net_salary": str(latest.net_salary),
                    "status": latest.status,
                }
                if latest
                else None
            ),
            "warnings": overview["warnings"],
        }
    )


@router.get(
    "/{employee_id}/payroll-history",
    response_model=Envelope[list[dict]],
    summary="Employee payroll history",
    description="All payslips for the employee with period, totals and payment status.",
)
def employee_payroll_history(
    employee_id: uuid.UUID, db: DbSession, org_id: CurrentOrgId, user: CurrentUser
):
    assert_can_access_employee(user, employee_id)
    service = EmployeeService(db, org_id)
    service.get(employee_id)  # 404 when missing or not in this organization
    history = service.payroll_history(employee_id)
    return Envelope(
        data=[
            {
                **row,
                "payslip_id": str(row["payslip_id"]),
                "contract_id": str(row["contract_id"]) if row["contract_id"] else None,
                "salary_structure_id": (
                    str(row["salary_structure_id"]) if row["salary_structure_id"] else None
                ),
                "period_start": row["period_start"].isoformat(),
                "period_end": row["period_end"].isoformat(),
                "gross_salary": str(row["gross_salary"]),
                "total_deductions": str(row["total_deductions"]),
                "net_salary": str(row["net_salary"]),
            }
            for row in history
        ]
    )
