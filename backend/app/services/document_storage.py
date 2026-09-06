"""On-disk storage for employee document files.

Files live under `settings.UPLOAD_DIR`, partitioned by organization, and are
named from the document's own UUID - never from the client-supplied filename.
That is the single most important rule here: an attacker who controls the
filename controls the write path, and "../../app/main.py" would otherwise
escape the upload directory entirely. The original name is kept only as
metadata on the row, for display and for the download's Content-Disposition.

The directory is never mounted as static files. Documents are ID proofs and
signed contracts, so every read goes back through the router's per-employee
ownership check; serving them from a guessable public path would make the
whole authorization layer decorative.
"""

from __future__ import annotations

import re
import unicodedata
import uuid
from pathlib import Path

from app.core.config import settings

# Extensions an employee document may legitimately have. Anything executable
# or scriptable is rejected: the files are only ever streamed back as
# attachments, but a stored .html or .svg becomes stored XSS the moment
# someone opens it from the same origin.
ALLOWED_EXTENSIONS: frozenset[str] = frozenset(
    {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx", ".xls", ".xlsx", ".txt", ".csv"}
)

# Content types accepted alongside the extension. Both must agree, so a
# renamed executable cannot ride in on a .pdf extension alone.
ALLOWED_CONTENT_TYPES: frozenset[str] = frozenset(
    {
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/webp",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/plain",
        "text/csv",
        "application/octet-stream",  # some browsers send this for .docx/.xlsx
    }
)


class DocumentStorageError(Exception):
    """Raised when a file cannot be accepted or read."""


def extension_of(filename: str) -> str:
    """The lowercased extension of `filename`, or "" if it has none.

    Only the final suffix is considered, so "payslip.pdf.exe" yields ".exe"
    and is rejected rather than passing on the ".pdf" in the middle.
    """
    return Path(filename or "").suffix.lower()


def safe_display_name(filename: str) -> str:
    """A filename safe to store as metadata and echo in a download header.

    Strips directory separators and control characters. This value never
    touches the write path - it is display only - but it does end up in a
    Content-Disposition header, where a stray quote or newline would let a
    caller inject header content.
    """
    name = Path(filename or "").name
    name = unicodedata.normalize("NFKD", name)
    name = re.sub(r"[\r\n\"\\]", "", name)
    name = re.sub(r"[\x00-\x1f\x7f]", "", name)
    name = name.strip() or "document"
    return name[:200]


def validate_upload(filename: str, content_type: str | None, size: int) -> None:
    """Rejects anything the store will not accept, with a user-facing reason."""
    ext = extension_of(filename)
    if not ext:
        raise DocumentStorageError(
            "The file has no extension, so its type cannot be determined."
        )
    if ext not in ALLOWED_EXTENSIONS:
        allowed = ", ".join(sorted(ALLOWED_EXTENSIONS))
        raise DocumentStorageError(
            f"Files of type '{ext}' are not accepted. Allowed types: {allowed}."
        )
    if content_type and content_type.split(";")[0].strip() not in ALLOWED_CONTENT_TYPES:
        raise DocumentStorageError(
            f"The file's content type '{content_type}' does not match an accepted document type."
        )
    if size <= 0:
        raise DocumentStorageError("The file is empty.")
    if size > settings.MAX_UPLOAD_BYTES:
        limit_mb = settings.MAX_UPLOAD_BYTES / (1024 * 1024)
        raise DocumentStorageError(
            f"The file is {size / (1024 * 1024):.1f} MB, which exceeds the {limit_mb:.0f} MB limit."
        )


def _root() -> Path:
    return Path(settings.UPLOAD_DIR).resolve()


def _org_dir(organization_id: uuid.UUID) -> Path:
    return _root() / str(organization_id)


def storage_key(organization_id: uuid.UUID, document_id: uuid.UUID, extension: str) -> str:
    """The stored path, relative to the upload root, for a document."""
    return f"{organization_id}/{document_id}{extension}"


def save(
    *,
    organization_id: uuid.UUID,
    document_id: uuid.UUID,
    extension: str,
    data: bytes,
) -> str:
    """Writes `data` and returns its storage key.

    The name is derived entirely from ids we generated, so no part of the
    path is attacker-controlled.
    """
    directory = _org_dir(organization_id)
    directory.mkdir(parents=True, exist_ok=True)
    key = storage_key(organization_id, document_id, extension)
    (_root() / key).write_bytes(data)
    return key


def resolve(key: str) -> Path:
    """Maps a stored key back to an absolute path, refusing to escape the root.

    Keys are generated by `save`, but they round-trip through the database,
    so this re-checks containment rather than trusting the stored value: a
    row edited to "../../etc/passwd" must not become a readable download.
    """
    root = _root()
    candidate = (root / key).resolve()
    if candidate != root and root not in candidate.parents:
        raise DocumentStorageError("Refusing to read a file outside the document store.")
    return candidate


def read(key: str) -> bytes:
    path = resolve(key)
    if not path.is_file():
        raise DocumentStorageError(
            "The stored file is missing. It may have been uploaded before file "
            "storage was enabled, or removed from disk."
        )
    return path.read_bytes()


def exists(key: str | None) -> bool:
    """True when `key` names a file that is actually on disk.

    Rows created before file storage existed carry a placeholder path, so the
    UI has to distinguish "has a real file" from "metadata only".
    """
    if not key:
        return False
    try:
        return resolve(key).is_file()
    except DocumentStorageError:
        return False
