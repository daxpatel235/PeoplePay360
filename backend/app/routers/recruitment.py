"""Recruitment router: Jobs, Candidates, Interviews, Pipeline."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy import select

from app.core.dependencies import CurrentOrgId, DbSession, require_permission
from app.core.permissions import P
from app.models.recruitment import Candidate, RecruitmentJob
from app.schemas.common import Envelope
from app.services.audit_service import AuditService

router = APIRouter(prefix="/recruitment", tags=["Recruitment"])


class JobRead(BaseModel):
    id: uuid.UUID
    title: str
    department: str
    openings: int
    employment_type: str
    location: str | None = None
    status: str
    description: str | None = None
    requirements: str | None = None

    class Config:
        from_attributes = True


class JobCreate(BaseModel):
    title: str
    department: str
    openings: int = 1
    employment_type: str = "FULL_TIME"
    location: str | None = None
    status: str = "OPEN"
    description: str | None = None
    requirements: str | None = None


class CandidateRead(BaseModel):
    id: uuid.UUID
    job_id: uuid.UUID | None = None
    full_name: str
    email: str
    phone: str | None = None
    status: str
    experience_years: int | None = None
    resume_url: str | None = None
    rating: int | None = None
    notes: str | None = None

    class Config:
        from_attributes = True


class CandidateCreate(BaseModel):
    job_id: uuid.UUID | None = None
    full_name: str
    email: str
    phone: str | None = None
    status: str = "APPLIED"
    experience_years: int | None = None
    resume_url: str | None = None
    rating: int | None = None
    notes: str | None = None


class CandidateStatusUpdate(BaseModel):
    status: str  # APPLIED, SCREENING, INTERVIEW, OFFER, HIRED, REJECTED
    rating: int | None = None
    notes: str | None = None


@router.get("/jobs", response_model=Envelope[list[JobRead]], summary="List Job Positions")
def list_jobs(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.RECRUITMENT_MANAGE))],
    status_filter: str | None = Query(None, alias="status"),
):
    stmt = select(RecruitmentJob).where(RecruitmentJob.organization_id == org_id)
    if status_filter:
        stmt = stmt.where(RecruitmentJob.status == status_filter)
    stmt = stmt.order_by(RecruitmentJob.title)
    items = db.execute(stmt).scalars().all()
    return Envelope(data=[JobRead.model_validate(j) for j in items])


@router.post("/jobs", response_model=Envelope[JobRead], status_code=status.HTTP_201_CREATED)
def create_job(
    payload: JobCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.RECRUITMENT_MANAGE))],
):
    job = RecruitmentJob(
        organization_id=org_id,
        title=payload.title,
        department=payload.department,
        openings=payload.openings,
        employment_type=payload.employment_type,
        location=payload.location,
        status=payload.status,
        description=payload.description,
        requirements=payload.requirements,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    AuditService(db).log(
        action="recruitment.job.create",
        user=user,
        entity_type="RecruitmentJob",
        entity_id=str(job.id),
        new_values=payload.model_dump(),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=JobRead.model_validate(job), message="Job position posted.")


@router.get("/candidates", response_model=Envelope[list[CandidateRead]], summary="List Candidates")
def list_candidates(
    db: DbSession,
    org_id: CurrentOrgId,
    _: Annotated[Any, Depends(require_permission(P.RECRUITMENT_MANAGE))],
    job_id: uuid.UUID | None = None,
    status_filter: str | None = Query(None, alias="status"),
):
    stmt = select(Candidate).where(Candidate.organization_id == org_id)
    if job_id:
        stmt = stmt.where(Candidate.job_id == job_id)
    if status_filter:
        stmt = stmt.where(Candidate.status == status_filter)
    stmt = stmt.order_by(Candidate.created_at.desc())
    items = db.execute(stmt).scalars().all()
    return Envelope(data=[CandidateRead.model_validate(c) for c in items])


@router.post("/candidates", response_model=Envelope[CandidateRead], status_code=status.HTTP_201_CREATED)
def create_candidate(
    payload: CandidateCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.RECRUITMENT_MANAGE))],
):
    candidate = Candidate(
        organization_id=org_id,
        job_id=payload.job_id,
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        status=payload.status,
        experience_years=payload.experience_years,
        resume_url=payload.resume_url,
        rating=payload.rating,
        notes=payload.notes,
    )
    db.add(candidate)
    db.commit()
    db.refresh(candidate)
    AuditService(db).log(
        action="recruitment.candidate.create",
        user=user,
        entity_type="Candidate",
        entity_id=str(candidate.id),
        new_values=payload.model_dump(),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=CandidateRead.model_validate(candidate), message="Candidate added.")


@router.patch("/candidates/{candidate_id}", response_model=Envelope[CandidateRead])
def update_candidate_status(
    candidate_id: uuid.UUID,
    payload: CandidateStatusUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.RECRUITMENT_MANAGE))],
):
    candidate = db.get(Candidate, candidate_id)
    if not candidate or candidate.organization_id != org_id:
        raise HTTPException(status_code=404, detail="Candidate not found")
    old_status = candidate.status
    candidate.status = payload.status
    if payload.rating is not None:
        candidate.rating = payload.rating
    if payload.notes is not None:
        candidate.notes = payload.notes
    db.commit()
    db.refresh(candidate)
    AuditService(db).log(
        action="recruitment.candidate.stage_change",
        user=user,
        entity_type="Candidate",
        entity_id=str(candidate.id),
        old_values={"status": old_status},
        new_values={"status": candidate.status},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return Envelope(data=CandidateRead.model_validate(candidate), message="Candidate status updated.")
