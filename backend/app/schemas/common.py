"""Shared response envelopes and pagination primitives."""

from __future__ import annotations

from math import ceil
from typing import Any, Generic, Sequence, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class Envelope(BaseModel, Generic[T]):
    """Standard success shape: {"data": ..., "message": ..., "meta": ...}."""

    data: T
    message: str | None = None
    meta: dict[str, Any] | None = None


# ---------------------------------------------------------------------------
# Lifecycle request bodies, shared by every domain.
#
# This API never deletes operational records - see
# app.services.archive_service. These are the request shapes for the actions
# that replace deletion, and they live here rather than in hr.py or
# payroll.py because both sides of the product use them.
# ---------------------------------------------------------------------------


class ArchiveRequest(BaseModel):
    """Body for every archive action across the API."""

    reason: str | None = Field(
        None, max_length=255,
        description="Why this record is being archived. Recorded on the "
        "record and in the audit log; shown on the Archived tab.",
    )


class SetActiveRequest(BaseModel):
    """Body for activate/deactivate toggles.

    Distinct from archiving: `active` controls whether something is offered
    for new work, archiving controls whether it appears in the workspace at
    all. Deactivation is always available; archiving can be blocked by
    references.
    """

    is_active: bool


class DuplicateRequest(BaseModel):
    """Body for duplicate actions, which need a fresh unique code."""

    code: str = Field(min_length=1, max_length=50)
    name: str | None = Field(
        None, max_length=150,
        description="Defaults to the source's name with '(copy)' appended.",
    )


class PageMeta(BaseModel):
    total: int
    page: int
    page_size: int
    total_pages: int


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int
    total_pages: int

    @classmethod
    def build(
        cls, items: Sequence[T], total: int, page: int, page_size: int
    ) -> "Page[T]":
        return cls(
            items=list(items),
            total=total,
            page=page,
            page_size=page_size,
            total_pages=max(1, ceil(total / page_size)) if page_size else 1,
        )


class PaginationParams(BaseModel):
    page: int = Field(1, ge=1)
    page_size: int = Field(25, ge=1, le=200)
    search: str | None = None
    sort_by: str | None = None
    sort_order: str = Field("asc", pattern="^(asc|desc)$")

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


class ErrorBody(BaseModel):
    code: str
    message: str
    details: Any | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


class MessageResponse(BaseModel):
    message: str
