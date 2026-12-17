/**
 * Document routes (6): list, metadata-only record, multipart upload, read, download, HR review.
 * Reading needs `employee:read`, adding and reviewing `employee:update`; downloads are attachments.
 *
 * Employees will reach their own documents through the self-service routes (/me), not here.
 */
import {
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  documentCreateSchema,
  documentStatusSchema,
  documentUploadSchema,
  fields,
  listQuerySchema,
} from "@peoplepay360/shared";
import { Hono } from "hono";
import { z } from "zod";
import { currentAuth, requirePermission, scopeOf } from "../auth/middleware.js";
import type { AppEnv } from "../context.js";
import { invalid } from "../errors.js";
import { timestamp } from "../format.js";
import { jsonBody, page, queryParams } from "../http.js";
import * as svc from "../services/documents.js";
import { fileExists, keyBelongsTo } from "../storage/documents.js";

/** Path of the one route allowed a body above the JSON limit (see app.ts). */
export const UPLOAD_PATH = "/api/v1/documents/upload";

const documentQuerySchema = listQuerySchema
  .pick({ page: true, pageSize: true, search: true })
  .extend({
    employeeId: fields.id().optional(),
    documentType: z.enum(DOCUMENT_TYPES).optional(),
    status: z.enum(DOCUMENT_STATUSES).optional(),
  });

const documentOut = (d: svc.DocumentRow, uploadDir: string) => ({
  id: d.id,
  employeeId: d.employeeId,
  employeeName: d.employeeName,
  documentType: d.documentType,
  documentName: d.documentName,
  fileSizeBytes: d.fileSizeBytes,
  status: d.status,
  expiryDate: d.expiryDate,
  notes: d.notes,
  /** False for metadata-only records, so the UI can disable Download. */
  hasFile: keyBelongsTo(d.fileUrl, d.organizationId, d.id) && fileExists(uploadDir, d.fileUrl),
  createdAt: timestamp(d.createdAt),
  updatedAt: timestamp(d.updatedAt),
});

/** `attachment` with an ASCII fallback name and the exact UTF-8 name (RFC 6266 / 5987). */
function contentDisposition(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/** Splits a multipart body into the file and its text fields ("" counts as not sent). */
function splitForm(form: Record<string, string | File | (string | File)[]>) {
  const { file, ...rest } = form;
  if (!(file instanceof File)) {
    throw invalid("Choose a file to upload.", {
      fields: [{ path: "file", message: "Choose a file to upload." }],
    });
  }
  const text: Record<string, string> = {};
  for (const [key, value] of Object.entries(rest)) {
    if (typeof value !== "string") {
      throw invalid("Only one file can be uploaded at a time.", {
        fields: [{ path: key, message: "Expected text." }],
      });
    }
    if (value.trim() !== "") text[key] = value;
  }
  return { file, fields: documentUploadSchema.parse(text) };
}

export const documentRoutes = new Hono<AppEnv>()
  .get("/", requirePermission("employee:read"), queryParams(documentQuerySchema), (c) => {
    const { db, config } = c.var.deps;
    const query = c.req.valid("query");
    const { items, total } = svc.listDocuments(db, currentAuth(c).organizationId, query);
    return c.json({
      data: page(
        items.map((d) => documentOut(d, config.uploadDir)),
        total,
        query,
      ),
    });
  })
  .post("/", requirePermission("employee:update"), jsonBody(documentCreateSchema), (c) => {
    const { db, clock, config } = c.var.deps;
    const row = svc.createDocumentRecord(db, scopeOf(c), c.req.valid("json"), clock.now());
    return c.json({ data: documentOut(row, config.uploadDir) }, 201);
  })
  .post("/upload", requirePermission("employee:update"), async (c) => {
    const { db, clock, config } = c.var.deps;
    const { file, fields: body } = splitForm(await c.req.parseBody({ all: true }));
    const row = svc.uploadDocument(
      db,
      scopeOf(c),
      body,
      { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) },
      config,
      clock.now(),
    );
    return c.json({ data: documentOut(row, config.uploadDir) }, 201);
  })
  .get("/:id", requirePermission("employee:read"), (c) => {
    const { db, config } = c.var.deps;
    const row = svc.findDocument(db, currentAuth(c).organizationId, c.req.param("id"));
    return c.json({ data: documentOut(row, config.uploadDir) });
  })
  .get("/:id/file", requirePermission("employee:read"), (c) => {
    const { db, clock, config } = c.var.deps;
    const { bytes, filename } = svc.downloadDocument(
      db,
      scopeOf(c),
      c.req.param("id"),
      config.uploadDir,
      clock.now(),
    );
    return c.body(new Uint8Array(bytes), 200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": contentDisposition(filename),
    });
  })
  .post(
    "/:id/status",
    requirePermission("employee:update"),
    jsonBody(documentStatusSchema),
    (c) => {
      const { db, clock, config } = c.var.deps;
      const row = svc.setDocumentStatus(
        db,
        scopeOf(c),
        c.req.param("id"),
        c.req.valid("json"),
        clock.now(),
      );
      return c.json({ data: documentOut(row, config.uploadDir) });
    },
  );
