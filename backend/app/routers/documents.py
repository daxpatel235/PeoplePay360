"""Employee documents router."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Any

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select

from app.core.dependencies import (
    CurrentOrgId,
    CurrentUser,
    DbSession,
    assert_can_access_employee,
    require_permission,
)
from app.core.permissions import P
from app.models.documents import EmployeeDocument
from app.models.hr import Employee
from app.schemas.common import Envelope
from app.services import document_storage
from app.services.audit_service import AuditService
from app.services.document_storage import DocumentStorageError

router = APIRouter(prefix="/documents", tags=["Documents"])


class DocumentRead(BaseModel):
    id: uuid.UUID
    employee_id: uuid.UUID
    employee_name: str | None = None
    document_type: str
    document_name: str
    file_url: str | None = None
    file_size_bytes: int | None = None
    status: str
    expiry_date: date | None = None
    notes: str | None = None
    # Surfaced because the documents list shows an upload date; without it the
    # UI rendered "Invalid Date" from an undefined field.
    created_at: datetime | None = None
    # False for rows seeded before file storage existed, whose file_url is a
    # placeholder path with nothing behind it. The UI uses this to disable
    # Download rather than offering a link that 404s.
    has_file: bool = False

    class Config:
        from_attributes = True


class DocumentCreate(BaseModel):
    employee_id: uuid.UUID
    document_type: str
    document_name: str
    file_url: str | None = None
    file_size_bytes: int | None = None
    expiry_date: date | None = None
    notes: str | None = None


@router.get("", response_model=Envelope[list[DocumentRead]], summary="List Employee Documents")
def list_documents(
    db: DbSession,
    org_id: CurrentOrgId,
    user: CurrentUser,
    employee_id: uuid.UUID | None = None,
    document_type: str | None = None,
):
    if employee_id:
        assert_can_access_employee(user, employee_id)
        stmt = select(EmployeeDocument).where(
            EmployeeDocument.organization_id == org_id,
            EmployeeDocument.employee_id == employee_id,
        )
    else:
        # Listing all employee documents requires HR/Admin privileges
        if not (
            P.EMPLOYEE_READ in user.permission_codes
            or P.EMPLOYEES_READ in user.permission_codes
        ):
            # If standard user with no employee_id provided, default to own documents
            if user.employee:
                stmt = select(EmployeeDocument).where(
                    EmployeeDocument.organization_id == org_id,
                    EmployeeDocument.employee_id == user.employee.id,
                )
            else:
                return Envelope(data=[])
        else:
            stmt = select(EmployeeDocument).where(EmployeeDocument.organization_id == org_id)

    if document_type:
        stmt = stmt.where(EmployeeDocument.document_type == document_type)
    stmt = stmt.order_by(EmployeeDocument.created_at.desc())
    items = db.execute(stmt).scalars().all()
    results = []
    for d in items:
        dr = DocumentRead.model_validate(d)
        if d.employee:
            dr.employee_name = d.employee.full_name
        dr.has_file = document_storage.exists(d.file_url)
        results.append(dr)
    return Envelope(data=results)


@router.post("", response_model=Envelope[DocumentRead], status_code=status.HTTP_201_CREATED)
def create_document(
    payload: DocumentCreate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: CurrentUser,
):
    # HR/Admin can upload for anyone; normal users can upload for themselves
    assert_can_access_employee(user, payload.employee_id)
    emp = db.get(Employee, payload.employee_id)
    if not emp or emp.organization_id != org_id:
        raise HTTPException(status_code=404, detail="Employee not found")

    doc = EmployeeDocument(
        organization_id=org_id,
        employee_id=payload.employee_id,
        document_type=payload.document_type,
        document_name=payload.document_name,
        file_url=payload.file_url or "/sample-doc.pdf",
        file_size_bytes=payload.file_size_bytes or 102400,
        expiry_date=payload.expiry_date,
        notes=payload.notes,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    AuditService(db).log(
        action="employee.document.upload",
        user=user,
        entity_type="EmployeeDocument",
        entity_id=str(doc.id),
        new_values=payload.model_dump(mode="json"),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    dr = DocumentRead.model_validate(doc)
    dr.employee_name = emp.full_name
    return Envelope(data=dr, message="Document uploaded successfully.")


@router.post(
    "/upload",
    response_model=Envelope[DocumentRead],
    status_code=status.HTTP_201_CREATED,
    summary="Upload a document file",
    description=(
        "Accepts a real file from the caller's machine (multipart/form-data) "
        "and stores it. An employee may upload only against their own record; "
        "HR and Admin may upload for anyone - the same ownership rule the "
        "listing uses. The stored file is never served from a public path: it "
        "comes back only through GET /documents/{id}/file."
    ),
    responses={
        403: {"description": "Uploading against another employee's record"},
        404: {"description": "Employee not found"},
        422: {"description": "File rejected (type, size, or empty)"},
    },
)
async def upload_document(
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: CurrentUser,
    file: UploadFile = File(..., description="The document file"),
    employee_id: uuid.UUID | None = Form(
        None, description="Defaults to the caller's own employee record"
    ),
    document_type: str = Form("OTHER"),
    document_name: str | None = Form(None),
    expiry_date: date | None = Form(None),
    notes: str | None = Form(None),
):
    # An employee uploading their own document should not have to know their
    # own employee id, so it defaults to their linked record.
    target_employee_id = employee_id
    if target_employee_id is None:
        if user.employee is None:
            raise HTTPException(
                status_code=404,
                detail=(
                    "No employee record is linked to your account, so there is "
                    "nothing to attach this document to."
                ),
            )
        target_employee_id = user.employee.id

    # Same ownership gate as the listing: raises 403 for someone else's record.
    assert_can_access_employee(user, target_employee_id)

    emp = db.get(Employee, target_employee_id)
    if not emp or emp.organization_id != org_id:
        raise HTTPException(status_code=404, detail="Employee not found")

    payload = await file.read()
    try:
        document_storage.validate_upload(
            file.filename or "", file.content_type, len(payload)
        )
    except DocumentStorageError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    display_name = document_storage.safe_display_name(file.filename or "document")
    extension = document_storage.extension_of(file.filename or "")

    # The row is created first so the file can be named from its id, keeping
    # every component of the write path server-generated.
    doc = EmployeeDocument(
        organization_id=org_id,
        employee_id=emp.id,
        document_type=document_type or "OTHER",
        document_name=(document_name or "").strip() or display_name,
        file_size_bytes=len(payload),
        status="PENDING_VERIFICATION",
        expiry_date=expiry_date,
        notes=notes,
    )
    db.add(doc)
    db.flush()

    try:
        doc.file_url = document_storage.save(
            organization_id=org_id,
            document_id=doc.id,
            extension=extension,
            data=payload,
        )
    except OSError as exc:
        # Leave no row pointing at a file that was never written.
        db.rollback()
        raise HTTPException(
            status_code=500, detail="The document could not be saved to storage."
        ) from exc

    AuditService(db).log(
        action="employee.document.upload",
        user=user,
        entity_type="EmployeeDocument",
        entity_id=str(doc.id),
        new_values={
            "employee_id": str(emp.id),
            "document_type": doc.document_type,
            "document_name": doc.document_name,
            "file_size_bytes": doc.file_size_bytes,
        },
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(doc)

    dr = DocumentRead.model_validate(doc)
    dr.employee_name = emp.full_name
    dr.has_file = True
    return Envelope(data=dr, message=f"Uploaded {doc.document_name}.")


@router.get(
    "/{document_id}/file",
    summary="Download a document's file",
    description=(
        "Streams the stored file as an attachment. Gated by the same "
        "per-employee ownership check as the listing, so an employee can "
        "download only their own documents."
    ),
    response_class=Response,
    responses={
        403: {"description": "Not your document"},
        404: {"description": "Document not found, or no file stored for it"},
    },
)
def download_document_file(
    document_id: uuid.UUID,
    db: DbSession,
    org_id: CurrentOrgId,
    user: CurrentUser,
):
    doc = db.get(EmployeeDocument, document_id)
    if doc is None or doc.organization_id != org_id:
        raise HTTPException(status_code=404, detail="Document not found")

    assert_can_access_employee(user, doc.employee_id)

    try:
        payload = document_storage.read(doc.file_url or "")
    except DocumentStorageError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    filename = document_storage.safe_display_name(doc.document_name or "document")
    return Response(
        content=payload,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )


class DocumentStatusUpdate(BaseModel):
    status: str
    notes: str | None = None


@router.patch(
    "/{document_id}",
    response_model=Envelope[DocumentRead],
    summary="Verify or reject a document",
    description=(
        "Records an HR decision on a submitted document. Deciding on one's own "
        "submission is not a self-service action, so this requires the "
        "employee-write permission that only HR and Admin hold - an employee "
        "may upload and read their documents but never mark them verified."
    ),
    responses={
        403: {"description": "Requires HR or Admin"},
        404: {"description": "Document not found"},
        422: {"description": "Unknown status value"},
    },
)
def update_document_status(
    document_id: uuid.UUID,
    payload: DocumentStatusUpdate,
    request: Request,
    db: DbSession,
    org_id: CurrentOrgId,
    user: Annotated[Any, Depends(require_permission(P.EMPLOYEE_UPDATE))],
):
    doc = db.get(EmployeeDocument, document_id)
    if doc is None or doc.organization_id != org_id:
        raise HTTPException(status_code=404, detail="Document not found")

    allowed = {"PENDING_VERIFICATION", "VERIFIED", "REJECTED", "EXPIRED"}
    new_status = (payload.status or "").upper().strip()
    if new_status not in allowed:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid status '{payload.status}'. Allowed: {', '.join(sorted(allowed))}.",
        )

    before = {"status": doc.status, "notes": doc.notes}
    doc.status = new_status
    if payload.notes is not None:
        doc.notes = payload.notes

    AuditService(db).log(
        action="employee.document.status_change",
        user=user,
        entity_type="EmployeeDocument",
        entity_id=str(doc.id),
        old_values=before,
        new_values={"status": doc.status, "notes": doc.notes},
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(doc)

    dr = DocumentRead.model_validate(doc)
    if doc.employee:
        dr.employee_name = doc.employee.full_name
    dr.has_file = document_storage.exists(doc.file_url)
    return Envelope(data=dr, message=f"Document marked {new_status.replace('_', ' ').lower()}.")
