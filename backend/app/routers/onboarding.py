"""Onboarding router: New joiners, checklist tasks."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy import select

from app.core.database import utcnow
from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.models.hr import Employee
from app.models.onboarding import OnboardingTask
from app.schemas.common import Envelope
from app.services.audit_service import AuditService

router = APIRouter(prefix="/onboarding", tags=["Onboarding"])


class OnboardingTaskRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str | None = None
    title: str
    category: str
    due_date: date | None = None
    is_completed: bool
    completed_at: datetime | None = None
    assigned_to: str | None = None
    notes: str | None = None

    class Config:
        from_attributes = True


class OnboardingTaskCreate(BaseModel):
    employee_id: uuid.UUID
    title: str
    category: str = "HR"
    due_date: date | None = None
    assigned_to: str | None = None
    notes: str | None = None


class NewJoinerRead(BaseModel):
    id: uuid.UUID
    employee_code: str
    full_name: str
    department: str
    job_position: str
    hire_date: date
    status: str
    pending_tasks: int = 0
    total_tasks: int = 0


@router.get("/checklist", response_model=Envelope[list[OnboardingTaskRead]], summary="List Onboarding Checklist Tasks")
def list_checklist(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.ONBOARDING_MANAGE))],
    employee_id: uuid.UUID | None = None,
):
    stmt = select(OnboardingTask).where(OnboardingTask.organization_id == org_id)
    if employee_id:
        stmt = stmt.where(OnboardingTask.employee_id == employee_id)
    stmt = stmt.order_by(OnboardingTask.created_at.desc())
    items = db.execute(stmt).scalars().all()
    results = []
    for item in items:
        tr = OnboardingTaskRead.model_validate(item)
        if item.employee:
            tr.employee_name = item.employee.full_name
        results.append(tr)
    return Envelope(data=results)


@router.post("/checklist", response_model=Envelope[OnboardingTaskRead], status_code=status.HTTP_201_CREATED)
def create_task(
    payload: OnboardingTaskCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.ONBOARDING_MANAGE))],
):
    emp = db.get(Employee, payload.employee_id)
    if not emp or emp.organization_id != org_id:
        raise HTTPException(status_code=404, detail="Employee not found")

    task = OnboardingTask(
        organization_id=org_id,
        employee_id=payload.employee_id,
        title=payload.title,
        category=payload.category,
        due_date=payload.due_date,
        assigned_to=payload.assigned_to,
        notes=payload.notes,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    AuditService(db).log(
        action="onboarding.task.create",
        user=user,
        entity_type="OnboardingTask",
        entity_id=str(task.id),
        new_values=payload.model_dump(mode="json"),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    tr = OnboardingTaskRead.model_validate(task)
    tr.employee_name = emp.full_name
    return Envelope(data=tr, message="Onboarding task created.")


@router.patch("/checklist/{task_id}/toggle", response_model=Envelope[OnboardingTaskRead])
def toggle_task(
    task_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.ONBOARDING_MANAGE))],
):
    task = db.get(OnboardingTask, task_id)
    if not task or task.organization_id != org_id:
        raise HTTPException(status_code=404, detail="Task not found")

    task.is_completed = not task.is_completed
    task.completed_at = utcnow() if task.is_completed else None
    db.commit()
    db.refresh(task)
    tr = OnboardingTaskRead.model_validate(task)
    if task.employee:
        tr.employee_name = task.employee.full_name
    return Envelope(data=tr, message="Task status updated.")


@router.get("/new-joiners", response_model=Envelope[list[NewJoinerRead]], summary="List New Joiners")
def list_new_joiners(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.ONBOARDING_MANAGE))],
):
    stmt = (
        select(Employee)
        .where(Employee.organization_id == org_id)
        .order_by(Employee.hire_date.desc())
        .limit(20)
    )
    employees = db.execute(stmt).scalars().all()
    results = []
    for e in employees:
        tasks = db.execute(
            select(OnboardingTask).where(OnboardingTask.employee_id == e.id)
        ).scalars().all()
        total = len(tasks)
        pending = sum(1 for t in tasks if not t.is_completed)
        results.append(
            NewJoinerRead(
                id=e.id,
                employee_code=e.employee_code,
                full_name=e.full_name,
                department=e.department,
                job_position=e.job_position,
                hire_date=e.hire_date,
                status=e.status,
                pending_tasks=pending,
                total_tasks=total,
            )
        )
    return Envelope(data=results)
