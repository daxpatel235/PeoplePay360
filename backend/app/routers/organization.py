"""Organization endpoints: Profile, Departments, Designations, Locations."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy import select

from app.core.dependencies import CurrentOrgId, CurrentUser, DbSession, require_permission
from app.core.permissions import P
from app.models.auth import Organization
from app.models.organization import Department, Designation, Location
from app.schemas.common import Envelope
from app.services.audit_service import AuditService

router = APIRouter(prefix="/organization", tags=["Organization"])


class OrgProfileRead(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    is_active: bool

    class Config:
        from_attributes = True


class DepartmentRead(BaseModel):
    id: uuid.UUID
    name: str
    code: str
    description: str | None = None
    manager_name: str | None = None
    is_active: bool

    class Config:
        from_attributes = True


class DepartmentCreate(BaseModel):
    name: str
    code: str
    description: str | None = None
    manager_name: str | None = None


class DesignationRead(BaseModel):
    id: uuid.UUID
    title: str
    department: str
    level: str
    description: str | None = None
    is_active: bool

    class Config:
        from_attributes = True


class DesignationCreate(BaseModel):
    title: str
    department: str
    level: str = "Mid-Level"
    description: str | None = None


class LocationRead(BaseModel):
    id: uuid.UUID
    name: str
    address: str | None = None
    city: str
    state: str | None = None
    country: str = "India"
    postal_code: str | None = None
    is_headquarters: bool = False

    class Config:
        from_attributes = True


class LocationCreate(BaseModel):
    name: str
    address: str | None = None
    city: str
    state: str | None = None
    country: str = "India"
    postal_code: str | None = None
    is_headquarters: bool = False


@router.get("/profile", response_model=Envelope[OrgProfileRead], summary="Get Organization Profile")
def get_organization_profile(db: DbSession, org_id: CurrentOrgId, _: CurrentUser):
    org = db.get(Organization, org_id)
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    return Envelope(data=OrgProfileRead.model_validate(org))


@router.get("/departments", response_model=Envelope[list[DepartmentRead]], summary="List Departments")
def list_departments(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.EMPLOYEE_READ))],
):
    stmt = select(Department).where(Department.organization_id == org_id).order_by(Department.name)
    items = db.execute(stmt).scalars().all()
    return Envelope(data=[DepartmentRead.model_validate(d) for d in items])


@router.post("/departments", response_model=Envelope[DepartmentRead], status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.EMPLOYEE_CREATE))],
):
    dept = Department(
        organization_id=org_id,
        name=payload.name,
        code=payload.code,
        description=payload.description,
        manager_name=payload.manager_name,
    )
    db.add(dept)
    db.commit()
    db.refresh(dept)
    AuditService(db).log(
        action="department.create",
        user=user,
        entity_type="Department",
        entity_id=str(dept.id),
        new_values=payload.model_dump(),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=DepartmentRead.model_validate(dept), message="Department created successfully.")


@router.get("/designations", response_model=Envelope[list[DesignationRead]], summary="List Designations")
def list_designations(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.EMPLOYEE_READ))],
):
    stmt = select(Designation).where(Designation.organization_id == org_id).order_by(Designation.title)
    items = db.execute(stmt).scalars().all()
    return Envelope(data=[DesignationRead.model_validate(d) for d in items])


@router.post("/designations", response_model=Envelope[DesignationRead], status_code=status.HTTP_201_CREATED)
def create_designation(
    payload: DesignationCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.EMPLOYEE_CREATE))],
):
    desig = Designation(
        organization_id=org_id,
        title=payload.title,
        department=payload.department,
        level=payload.level,
        description=payload.description,
    )
    db.add(desig)
    db.commit()
    db.refresh(desig)
    AuditService(db).log(
        action="designation.create",
        user=user,
        entity_type="Designation",
        entity_id=str(desig.id),
        new_values=payload.model_dump(),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=DesignationRead.model_validate(desig), message="Designation created successfully.")


@router.get("/locations", response_model=Envelope[list[LocationRead]], summary="List Locations")
def list_locations(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.EMPLOYEE_READ))],
):
    stmt = select(Location).where(Location.organization_id == org_id).order_by(Location.name)
    items = db.execute(stmt).scalars().all()
    return Envelope(data=[LocationRead.model_validate(loc) for loc in items])


@router.post("/locations", response_model=Envelope[LocationRead], status_code=status.HTTP_201_CREATED)
def create_location(
    payload: LocationCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.EMPLOYEE_CREATE))],
):
    loc = Location(
        organization_id=org_id,
        name=payload.name,
        address=payload.address,
        city=payload.city,
        state=payload.state,
        country=payload.country,
        postal_code=payload.postal_code,
        is_headquarters=payload.is_headquarters,
    )
    db.add(loc)
    db.commit()
    db.refresh(loc)
    AuditService(db).log(
        action="location.create",
        user=user,
        entity_type="Location",
        entity_id=str(loc.id),
        new_values=payload.model_dump(),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=LocationRead.model_validate(loc), message="Location created successfully.")
