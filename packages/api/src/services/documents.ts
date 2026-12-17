/**
 * Document rules: list, metadata-only records, uploads (row and file saved together or not at all).
 * Downloads serve only the row's own file and are audited; HR review changes the status.
 *
 * Ported from the old `routers/documents.py`. If anything fails after the file is written, the
 * row is rolled back and the file removed, so neither exists without the other.
 */
import { schema, type Db } from "@peoplepay360/db";
import type {
  DocumentCreate,
  DocumentStatusChange,
  DocumentStatus,
  DocumentType,
  DocumentUpload,
} from "@peoplepay360/shared";
import { and, count, desc, eq } from "drizzle-orm";
import { audit, changes } from "../audit.js";
import type { Scope } from "../context.js";
import { invalid, notFound } from "../errors.js";
import {
  checkUpload,
  DocumentFileError,
  extensionOf,
  keyBelongsTo,
  readFile,
  removeFile,
  safeDisplayName,
  saveFile,
  storageKey,
} from "../storage/documents.js";
import { paging, searchAny, where } from "./common.js";
import { findEmployee } from "./employees.js";

const { employeeDocuments, employees } = schema;

export type DocumentRow = typeof employeeDocuments.$inferSelect & { employeeName: string };

export interface DocumentQuery {
  page: number;
  pageSize: number;
  search?: string | undefined;
  employeeId?: string | undefined;
  documentType?: DocumentType | undefined;
  status?: DocumentStatus | undefined;
}

export interface UploadedFile {
  name: string;
  type: string;
  bytes: Uint8Array;
}

export interface StorageOptions {
  uploadDir: string;
  maxUploadBytes: number;
}

const selection = {
  document: employeeDocuments,
  firstName: employees.firstName,
  lastName: employees.lastName,
};

const withName = (r: {
  document: typeof employeeDocuments.$inferSelect;
  firstName: string;
  lastName: string;
}) => ({
  ...r.document,
  employeeName: `${r.firstName} ${r.lastName}`,
});

export function listDocuments(db: Db, organizationId: string, query: DocumentQuery) {
  const filter = where(
    eq(employeeDocuments.organizationId, organizationId),
    query.employeeId ? eq(employeeDocuments.employeeId, query.employeeId) : undefined,
    query.documentType ? eq(employeeDocuments.documentType, query.documentType) : undefined,
    query.status ? eq(employeeDocuments.status, query.status) : undefined,
    searchAny(query.search, [
      employeeDocuments.documentName,
      employees.firstName,
      employees.lastName,
    ]),
  );
  const total =
    db
      .select({ n: count() })
      .from(employeeDocuments)
      .innerJoin(employees, eq(employees.id, employeeDocuments.employeeId))
      .where(filter)
      .get()?.n ?? 0;
  const items = db
    .select(selection)
    .from(employeeDocuments)
    .innerJoin(employees, eq(employees.id, employeeDocuments.employeeId))
    .where(filter)
    .orderBy(desc(employeeDocuments.createdAt), desc(employeeDocuments.id))
    .limit(paging(query).limit)
    .offset(paging(query).offset)
    .all()
    .map(withName);
  return { items, total };
}

export function findDocument(db: Db, organizationId: string, id: string): DocumentRow {
  const row = db
    .select(selection)
    .from(employeeDocuments)
    .innerJoin(employees, eq(employees.id, employeeDocuments.employeeId))
    .where(and(eq(employeeDocuments.id, id), eq(employeeDocuments.organizationId, organizationId)))
    .get();
  if (!row) throw notFound("Document");
  return withName(row);
}

/** New documents go only to a live employee of the caller's company. */
function liveEmployee(db: Db, organizationId: string, employeeId: string) {
  const employee = findEmployee(db, organizationId, employeeId);
  if (employee.isArchived) {
    throw invalid("Some fields need attention.", {
      fields: [{ path: "employeeId", message: "This employee is archived." }],
    });
  }
  return employee;
}

/** A record without a file (e.g. "passport seen, kept on paper"). */
export function createDocumentRecord(db: Db, scope: Scope, body: DocumentCreate, now: Date) {
  return db.transaction((tx) => {
    liveEmployee(tx, scope.organizationId, body.employeeId);
    const row = tx
      .insert(employeeDocuments)
      .values({ ...body, organizationId: scope.organizationId, createdAt: now, updatedAt: now })
      .returning()
      .get();
    audit(
      tx,
      scope,
      {
        action: "employee.document.create",
        entityType: "EmployeeDocument",
        entityId: row.id,
        newValues: body,
      },
      now,
    );
    return findDocument(tx, scope.organizationId, row.id);
  });
}

export function uploadDocument(
  db: Db,
  scope: Scope,
  body: DocumentUpload,
  file: UploadedFile,
  storage: StorageOptions,
  now: Date,
) {
  try {
    checkUpload(
      { name: file.name, type: file.type, size: file.bytes.length },
      file.bytes,
      storage.maxUploadBytes,
    );
  } catch (error) {
    if (error instanceof DocumentFileError) {
      throw invalid(error.message, { fields: [{ path: "file", message: error.message }] });
    }
    throw error;
  }

  let written: string | null = null;
  try {
    return db.transaction((tx) => {
      liveEmployee(tx, scope.organizationId, body.employeeId);
      const row = tx
        .insert(employeeDocuments)
        .values({
          organizationId: scope.organizationId,
          employeeId: body.employeeId,
          documentType: body.documentType,
          documentName: body.documentName ?? safeDisplayName(file.name),
          fileSizeBytes: file.bytes.length,
          status: "PENDING_REVIEW",
          expiryDate: body.expiryDate ?? null,
          notes: body.notes ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();
      // Named from ids only, after the row exists, so no part of the path comes from the client.
      const key = storageKey(scope.organizationId, row.id, extensionOf(file.name));
      saveFile(storage.uploadDir, key, file.bytes);
      written = key;
      tx.update(employeeDocuments)
        .set({ fileUrl: key })
        .where(eq(employeeDocuments.id, row.id))
        .run();
      audit(
        tx,
        scope,
        {
          action: "employee.document.upload",
          entityType: "EmployeeDocument",
          entityId: row.id,
          newValues: {
            employeeId: row.employeeId,
            documentType: row.documentType,
            documentName: row.documentName,
            fileSizeBytes: row.fileSizeBytes,
          },
        },
        now,
      );
      return findDocument(tx, scope.organizationId, row.id);
    });
  } catch (error) {
    if (written) removeFile(storage.uploadDir, written);
    throw error;
  }
}

/** The stored file of this exact row, with a safe download name. Every download is audited. */
export function downloadDocument(db: Db, scope: Scope, id: string, uploadDir: string, now: Date) {
  const doc = findDocument(db, scope.organizationId, id);
  if (!doc.fileUrl || !keyBelongsTo(doc.fileUrl, doc.organizationId, doc.id)) {
    throw notFound("File for this document");
  }
  let bytes: Buffer;
  try {
    bytes = readFile(uploadDir, doc.fileUrl);
  } catch (error) {
    if (error instanceof DocumentFileError) throw notFound("File for this document");
    throw error;
  }
  audit(
    db,
    scope,
    { action: "employee.document.download", entityType: "EmployeeDocument", entityId: doc.id },
    now,
  );
  const ext = extensionOf(doc.fileUrl);
  const name = safeDisplayName(doc.documentName);
  return { bytes, filename: extensionOf(name) === ext ? name : `${name}${ext}` };
}

/** HR review: verify, reject or mark expired. */
export function setDocumentStatus(
  db: Db,
  scope: Scope,
  id: string,
  body: DocumentStatusChange,
  now: Date,
) {
  return db.transaction((tx) => {
    const before = findDocument(tx, scope.organizationId, id);
    const diff = changes(before, body);
    if (!diff) return before;
    tx.update(employeeDocuments)
      .set({ ...body, updatedAt: now })
      .where(eq(employeeDocuments.id, id))
      .run();
    audit(
      tx,
      scope,
      {
        action: "employee.document.status_change",
        entityType: "EmployeeDocument",
        entityId: id,
        ...diff,
      },
      now,
    );
    return findDocument(tx, scope.organizationId, id);
  });
}
