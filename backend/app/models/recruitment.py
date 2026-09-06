"""Recruitment models: Job positions, Candidates, Interviews."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import GUID, Base, JSONBType, TZDateTime
from app.models.base import OrgScopedMixin, TimestampMixin, UUIDMixin


class RecruitmentJob(OrgScopedMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "recruitment_jobs"

    title: Mapped[str] = mapped_column(String(150), nullable=False)
    department: Mapped[str] = mapped_column(String(100), nullable=False)
    openings: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    employment_type: Mapped[str] = mapped_column(String(50), default="FULL_TIME", nullable=False)
    location: Mapped[str | None] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(30), default="OPEN", nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    requirements: Mapped[str | None] = mapped_column(Text)

    candidates: Mapped[list["Candidate"]] = relationship(
        back_populates="job", cascade="all, delete-orphan", lazy="selectin"
    )


class Candidate(OrgScopedMixin, UUIDMixin, TimestampMixin, Base):
    __tablename__ = "candidates"

    job_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("recruitment_jobs.id", ondelete="SET NULL")
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(50), default="APPLIED", nullable=False)  # APPLIED, SCREENING, INTERVIEW, OFFER, HIRED, REJECTED
    experience_years: Mapped[int | None] = mapped_column(Integer)
    resume_url: Mapped[str | None] = mapped_column(String(500))
    rating: Mapped[int | None] = mapped_column(Integer)  # 1-5
    notes: Mapped[str | None] = mapped_column(Text)

    job: Mapped[RecruitmentJob | None] = relationship(back_populates="candidates")
