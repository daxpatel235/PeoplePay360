"""Schemas for the self-service ("My Workspace") screens: own profile, own
time off, own mail inbox. All scoped to the caller's own employee/user
record - never accept an id from the client for whose data to touch."""

from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field


class MyTimeOffRequestCreate(BaseModel):
    time_off_type_id: uuid.UUID
    start_date: date
    end_date: date
    reason: str | None = None


class MailRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sender_name: str
    category: str
    subject: str
    body: str
    related_entity_type: str | None = None
    related_entity_id: str | None = None
    read_at: datetime | None = None
    created_at: datetime


class ManagerInfo(BaseModel):
    id: uuid.UUID
    full_name: str
    email: str
    role: str


class TimeOffDecisionRequest(BaseModel):
    reason: str | None = Field(None, description="Required when declining.")
