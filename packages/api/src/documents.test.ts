/**
 * Tests for the documents API: upload with type and content checks, metadata-only records,
 * download with safe headers and an audit entry, HR review, filters, permissions and the second
 * company that must never see or fetch another company's files.
 */
import { schema } from "@peoplepay360/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Client, seedEmployee, setupApi, signedIn, type TestContext } from "./test-helpers.js";

const BASE = "/api/v1/documents";
const PDF = new TextEncoder().encode("%PDF-1.7\nhello\n");

let ctx: TestContext;
let hr: Client;
let otherHr: Client;
let employeeId: string;

type Res = { status: number; body: Record<string, unknown> | null };
const data = (res: Res) => res.body?.data as Record<string, unknown>;
const items = (res: Res) => data(res).items as Record<string, unknown>[];
const fieldErrors = (res: Res) =>
  ((res.body?.error as { details?: { fields?: { path: string }[] } }).details?.fields ?? []).map(
    (f) => f.path,
  );

function form(
  fields: Record<string, string>,
  file?: { name: string; bytes: Uint8Array<ArrayBuffer>; type?: string },
) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  if (file) f.set("file", new File([file.bytes], file.name, { type: file.type ?? "" }));
  return f;
}

async function upload(fields: Record<string, string> = {}, name = "Aadhaar Card.pdf", bytes = PDF) {
  return hr.post(
    `${BASE}/upload`,
    form({ employeeId, documentType: "ID_PROOF", ...fields }, { name, bytes }),
  );
}

beforeEach(async () => {
  ctx = await setupApi();
  hr = await signedIn(ctx, ctx.companyA.users.HR_MANAGER.email);
  otherHr = await signedIn(ctx, ctx.companyB.users.HR_MANAGER.email);
  employeeId = seedEmployee(ctx.db, ctx.companyA.id, { firstName: "Asha", lastName: "Rao" }).id;
});
afterEach(() => ctx.cleanup());

const auditActions = (entityId: string) =>
  ctx.db
    .select()
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.entityId, entityId))
    .all()
    .map((a) => a.action);

describe("uploading", () => {
  it("stores the file under server-made ids, pending review, and audits it", async () => {
    const res = await upload({ notes: "Front side" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const doc = data(res);
    expect(doc).toMatchObject({
      employeeId,
      employeeName: "Asha Rao",
      documentType: "ID_PROOF",
      documentName: "Aadhaar Card.pdf",
      fileSizeBytes: PDF.length,
      status: "PENDING_REVIEW",
      notes: "Front side",
      hasFile: true,
    });
    const row = ctx.db.select().from(schema.employeeDocuments).get();
    expect(row?.fileUrl).toBe(`${ctx.companyA.id}/${String(doc.id)}.pdf`);
    expect(auditActions(doc.id as string)).toEqual(["employee.document.upload"]);
  });

  it("refuses a renamed program and other unsafe files, storing nothing", async () => {
    const exe = new TextEncoder().encode("MZ\x90\x00");
    for (const [name, bytes] of [
      ["salary.pdf", exe],
      ["run.exe", exe],
      ["page.html", new TextEncoder().encode("<script>")],
      ["empty.pdf", new Uint8Array(0)],
    ] as const) {
      const res = await upload({}, name, bytes);
      expect(res.status, name).toBe(422);
      expect(fieldErrors(res)).toEqual(["file"]);
    }
    expect(ctx.db.select().from(schema.employeeDocuments).all()).toEqual([]);
  });

  it("enforces the size limit", async () => {
    ctx.cleanup();
    ctx = await setupApi({ maxUploadBytes: 1024 });
    hr = await signedIn(ctx, ctx.companyA.users.HR_MANAGER.email);
    employeeId = seedEmployee(ctx.db, ctx.companyA.id).id;
    const big = new Uint8Array(2048);
    big.set(PDF);
    expect((await upload({}, "big.pdf", big)).status).toBe(422);
    // Far above the limit, the body itself is refused before it is read.
    expect((await upload({}, "huge.pdf", new Uint8Array(200 * 1024))).status).toBe(413);
  });

  it("needs a file, a known type and no extra fields", async () => {
    expect(fieldErrors(await hr.post(`${BASE}/upload`, form({ employeeId })))).toEqual(["file"]);
    expect((await upload({ documentType: "PASSPORT" })).status).toBe(422);
    expect((await upload({ organizationId: ctx.companyB.id })).status).toBe(422);
  });

  it("defaults the type to OTHER and the name to the file's name", async () => {
    const res = await hr.post(
      `${BASE}/upload`,
      form({ employeeId }, { name: "C:\\scans\\offer.pdf", bytes: PDF }),
    );
    expect(data(res)).toMatchObject({ documentType: "OTHER", documentName: "offer.pdf" });
  });

  it("can't attach a file to another company's or an archived employee", async () => {
    const foreign = seedEmployee(ctx.db, ctx.companyB.id).id;
    expect((await upload({ employeeId: foreign })).status).toBe(404);
    const archived = seedEmployee(ctx.db, ctx.companyA.id, { isArchived: true }).id;
    expect(fieldErrors(await upload({ employeeId: archived }))).toEqual(["employeeId"]);
  });
});

describe("downloading", () => {
  it("returns the exact bytes as an attachment and audits the download", async () => {
    const id = data(await upload({ documentName: "Aadhaar – front" })).id as string;
    const res = await hr.get(`${BASE}/${id}/file`);
    expect(res.status).toBe(200);
    expect(res.bytes).toEqual(PDF);
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toBe(
      `attachment; filename="Aadhaar _ front.pdf"; filename*=UTF-8''${encodeURIComponent("Aadhaar – front.pdf")}`,
    );
    expect(auditActions(id)).toEqual(["employee.document.upload", "employee.document.download"]);
  });

  it("serves only the file written for that row", async () => {
    const id = data(await upload()).id as string;
    // A row edited to point at another document's file must not serve it.
    const other = data(await upload({}, "other.pdf")).id as string;
    const otherKey = ctx.db
      .select()
      .from(schema.employeeDocuments)
      .where(eq(schema.employeeDocuments.id, other))
      .get()!.fileUrl;
    ctx.db
      .update(schema.employeeDocuments)
      .set({ fileUrl: otherKey })
      .where(eq(schema.employeeDocuments.id, id))
      .run();
    expect((await hr.get(`${BASE}/${id}/file`)).status).toBe(404);
    expect(data(await hr.get(`${BASE}/${id}`)).hasFile).toBe(false);
  });

  it("reports a metadata-only record as having no file", async () => {
    const res = await hr.post(BASE, {
      employeeId,
      documentType: "CERTIFICATE",
      documentName: "Degree (paper copy)",
    });
    expect(res.status).toBe(201);
    expect(data(res)).toMatchObject({ hasFile: false, status: "VERIFIED" });
    expect((await hr.get(`${BASE}/${String(data(res).id)}/file`)).status).toBe(404);
  });

  it("never lets another company see or fetch the file", async () => {
    const id = data(await upload()).id as string;
    expect(data(await otherHr.get(BASE)).total).toBe(0);
    expect((await otherHr.get(`${BASE}/${id}`)).status).toBe(404);
    expect((await otherHr.get(`${BASE}/${id}/file`)).status).toBe(404);
    expect((await otherHr.post(`${BASE}/${id}/status`, { status: "VERIFIED" })).status).toBe(404);
  });

  it("is HR-only: a self-service user gets 403", async () => {
    const id = data(await upload()).id as string;
    const user = await signedIn(ctx, ctx.companyA.users.USER.email);
    expect((await user.get(`${BASE}/${id}/file`)).status).toBe(403);
    const payroll = await signedIn(ctx, ctx.companyA.users.HR_PAYROLL_MANAGER.email);
    expect((await payroll.get(`${BASE}/${id}/file`)).status).toBe(200);
    expect((await payroll.post(`${BASE}/${id}/status`, { status: "VERIFIED" })).status).toBe(403);
  });
});

describe("review and listing", () => {
  it("verifies or rejects with notes, audited with before and after", async () => {
    const id = data(await upload()).id as string;
    const res = await hr.post(`${BASE}/${id}/status`, { status: "REJECTED", notes: "Blurred" });
    expect(data(res)).toMatchObject({ status: "REJECTED", notes: "Blurred" });
    const entry = ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, "employee.document.status_change"))
      .get();
    expect(entry).toMatchObject({
      oldValues: { status: "PENDING_REVIEW", notes: null },
      newValues: { status: "REJECTED", notes: "Blurred" },
    });
    expect((await hr.post(`${BASE}/${id}/status`, { status: "LOST" })).status).toBe(422);
  });

  it("filters by employee, type, status and search, newest first", async () => {
    const ravi = seedEmployee(ctx.db, ctx.companyA.id, { firstName: "Ravi", lastName: "Kumar" }).id;
    await upload({ documentName: "PAN card", documentType: "TAX_FORM" });
    ctx.clock.advance(1000);
    await upload({ employeeId: ravi, documentName: "Resume" });
    const names = async (q: string) =>
      items(await hr.get(`${BASE}?${q}`)).map((d) => d.documentName);
    expect(await names("")).toEqual(["Resume", "PAN card"]);
    expect(await names(`employeeId=${ravi}`)).toEqual(["Resume"]);
    expect(await names("documentType=TAX_FORM")).toEqual(["PAN card"]);
    expect(await names("status=VERIFIED")).toEqual([]);
    expect(await names("search=kumar")).toEqual(["Resume"]);
  });
});
