"""Real file upload/download for employee documents.

Covers the security boundary as much as the happy path: these files are ID
proofs and signed contracts, so cross-employee access and hostile filenames
matter more than the roundtrip itself.
"""

import io

from fastapi.testclient import TestClient
from sqlalchemy import select
from tests.test_payment_import import client, auth_header  # noqa: F401
from app.core.database import get_db
from app.main import app as fastapi_app
from app.models.auth import User
from app.models.hr import Employee

PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"

def _link(email, code):
    db = next(fastapi_app.dependency_overrides[get_db]())
    u = db.execute(select(User).where(User.email == email)).scalars().first()
    e = db.execute(select(Employee).where(Employee.employee_code == code)).scalars().first()
    e.user_id = u.id; db.commit()
    return str(e.id)

def _f(name, data=PDF, ct="application/pdf"):
    return {"file": (name, io.BytesIO(data), ct)}

def test_upload_download_roundtrip(client: TestClient):
    emp1 = _link("user@test.com", "EMP001")
    h = auth_header(client, "user@test.com")

    r = client.post("/api/v1/documents/upload", headers=h,
                    files=_f("My Aadhaar.pdf"), data={"document_type": "ID_PROOF"})
    print("\nupload ->", r.status_code, r.json().get("message") or r.text[:200])
    assert r.status_code == 201, r.text
    doc = r.json()["data"]
    assert doc["has_file"] is True
    assert doc["file_size_bytes"] == len(PDF)
    print("  stored key:", doc["file_url"], "| name:", doc["document_name"], "| status:", doc["status"])

    dl = client.get(f"/api/v1/documents/{doc['id']}/file", headers=h)
    print("download ->", dl.status_code, "bytes:", len(dl.content), "match:", dl.content == PDF)
    assert dl.status_code == 200 and dl.content == PDF
    assert "attachment" in dl.headers.get("content-disposition", "")

    lst = client.get("/api/v1/documents", headers=h).json()["data"]
    print("listed:", [(d["document_name"], d["has_file"]) for d in lst])
    assert any(d["id"] == doc["id"] and d["has_file"] for d in lst)

def test_other_employees_document_is_forbidden(client: TestClient):
    _link("user@test.com", "EMP001")
    emp2 = _link("hr_payroll_user@test.com", "EMP002")

    h2 = auth_header(client, "hr_payroll_user@test.com")
    up = client.post("/api/v1/documents/upload", headers=h2, files=_f("theirs.pdf"))
    doc2 = up.json()["data"]; assert up.status_code == 201

    h1 = auth_header(client, "user@test.com")
    # Cannot download someone else's file...
    dl = client.get(f"/api/v1/documents/{doc2['id']}/file", headers=h1)
    print("\ncross-user download ->", dl.status_code)
    assert dl.status_code == 403, "MUST NOT read another employee's document"
    # ...nor upload against their record.
    up2 = client.post("/api/v1/documents/upload", headers=h1,
                      files=_f("planted.pdf"), data={"employee_id": emp2})
    print("cross-user upload   ->", up2.status_code)
    assert up2.status_code == 403
    # ...and their doc must not appear in my listing.
    mine = client.get("/api/v1/documents", headers=h1).json()["data"]
    print("my listing has their doc:", any(d["id"] == doc2["id"] for d in mine))
    assert not any(d["id"] == doc2["id"] for d in mine)

def test_rejects_bad_files(client: TestClient):
    _link("user@test.com", "EMP001")
    h = auth_header(client, "user@test.com")
    cases = [
        ("evil.exe", b"MZ\x90", "application/octet-stream", "executable"),
        ("shell.html", b"<script>alert(1)</script>", "text/html", "html/xss"),
        ("noext",     PDF, "application/pdf", "no extension"),
        ("empty.pdf", b"", "application/pdf", "empty file"),
        ("big.pdf",   b"x" * (11 * 1024 * 1024), "application/pdf", "over 10MB"),
        ("sneaky.pdf.exe", b"MZ", "application/pdf", "double extension"),
    ]
    print()
    for name, data, ct, label in cases:
        r = client.post("/api/v1/documents/upload", headers=h, files=_f(name, data, ct))
        msg = r.json().get("error", {}).get("message", "")[:60]
        print(f"  {label:18} {name:16} -> {r.status_code}  {msg}")
        assert r.status_code == 422, f"{label} should be rejected"

def test_path_traversal_filename_is_neutralised(client: TestClient):
    _link("user@test.com", "EMP001")
    h = auth_header(client, "user@test.com")
    r = client.post("/api/v1/documents/upload", headers=h,
                    files=_f("../../../../app/main.pdf"))
    print("\ntraversal upload ->", r.status_code)
    assert r.status_code == 201
    doc = r.json()["data"]
    print("  stored key:", doc["file_url"])
    print("  display name:", doc["document_name"])
    assert ".." not in doc["file_url"], "storage key must not contain traversal"
    assert str(doc["id"]) in doc["file_url"], "file must be named from its own id"

def test_legacy_rows_report_no_file(client: TestClient):
    """A metadata-only row (the seeded kind) must not offer a download."""
    emp1 = _link("user@test.com", "EMP001")
    h = auth_header(client, "user@test.com")
    made = client.post("/api/v1/documents", headers=h, json={
        "employee_id": emp1, "document_type": "CONTRACT", "document_name": "Legacy.pdf"})
    assert made.status_code == 201
    doc = made.json()["data"]
    lst = client.get("/api/v1/documents", headers=h).json()["data"]
    row = next(d for d in lst if d["id"] == doc["id"])
    print("\nlegacy row has_file:", row["has_file"], "| file_url:", row["file_url"])
    assert row["has_file"] is False
    dl = client.get(f"/api/v1/documents/{doc['id']}/file", headers=h)
    print("legacy download ->", dl.status_code)
    assert dl.status_code == 404


def test_verify_requires_hr(client: TestClient):
    """An employee may upload and read, but must never self-verify."""
    _link("user@test.com", "EMP001")
    h = auth_header(client, "user@test.com")
    up = client.post("/api/v1/documents/upload", headers=h, files=_f("id.pdf"))
    doc = up.json()["data"]
    assert doc["status"] == "PENDING_VERIFICATION"

    self_verify = client.patch(f"/api/v1/documents/{doc['id']}",
                               headers=h, json={"status": "VERIFIED"})
    print("\nemployee self-verify ->", self_verify.status_code)
    assert self_verify.status_code == 403, "employee must not verify their own document"

    hr = auth_header(client, "hr_manager@test.com")
    ok = client.patch(f"/api/v1/documents/{doc['id']}", headers=hr, json={"status": "VERIFIED"})
    print("hr verify            ->", ok.status_code, ok.json().get("message", ""))
    assert ok.status_code == 200
    assert ok.json()["data"]["status"] == "VERIFIED"

    bad = client.patch(f"/api/v1/documents/{doc['id']}", headers=hr, json={"status": "NONSENSE"})
    print("invalid status       ->", bad.status_code)
    assert bad.status_code == 422


def test_created_at_is_returned(client: TestClient):
    _link("user@test.com", "EMP001")
    h = auth_header(client, "user@test.com")
    client.post("/api/v1/documents/upload", headers=h, files=_f("x.pdf"))
    row = client.get("/api/v1/documents", headers=h).json()["data"][0]
    print("\ncreated_at:", row["created_at"], "| document_name:", row["document_name"])
    assert row["created_at"], "UI shows an upload date; it must be present"
    assert row["document_name"]
