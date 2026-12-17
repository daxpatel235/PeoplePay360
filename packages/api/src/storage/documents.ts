/**
 * Disk storage for document files: allow-listed types whose first bytes must match, and a size limit.
 * Names come from ids only, writes go through a temporary file, no path can leave the upload folder.
 *
 * Ported from the old `services/document_storage.py`. Files are named
 * `<organizationId>/<documentId><ext>`, never from the client's filename, and are only read back
 * through the API's permission check. The content check is new: a renamed program can't pass as a PDF.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";

/** What each accepted extension's content must look like. */
type Sniff = (bytes: Uint8Array) => boolean;

const startsWith =
  (...signature: number[]): Sniff =>
  (bytes) =>
    signature.every((b, i) => bytes[i] === b);

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

const isPdf = startsWith(...ascii("%PDF-"));
const isPng = startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const isJpeg = startsWith(0xff, 0xd8, 0xff);
const isWebp: Sniff = (b) =>
  startsWith(...ascii("RIFF"))(b) && ascii("WEBP").every((c, i) => b[8 + i] === c);
/** .docx / .xlsx are ZIP containers. */
const isZip = startsWith(0x50, 0x4b, 0x03, 0x04);
/** .doc / .xls are OLE compound files. */
const isOle = startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
/** Plain text: valid UTF-8 with no NUL bytes. */
const isText: Sniff = (b) => {
  if (b.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
};

interface FileKind {
  sniff: Sniff;
  contentTypes: readonly string[];
}

const KINDS: Readonly<Record<string, FileKind>> = {
  ".pdf": { sniff: isPdf, contentTypes: ["application/pdf"] },
  ".png": { sniff: isPng, contentTypes: ["image/png"] },
  ".jpg": { sniff: isJpeg, contentTypes: ["image/jpeg"] },
  ".jpeg": { sniff: isJpeg, contentTypes: ["image/jpeg"] },
  ".webp": { sniff: isWebp, contentTypes: ["image/webp"] },
  ".doc": { sniff: isOle, contentTypes: ["application/msword"] },
  ".xls": { sniff: isOle, contentTypes: ["application/vnd.ms-excel"] },
  ".docx": {
    sniff: isZip,
    contentTypes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  },
  ".xlsx": {
    sniff: isZip,
    contentTypes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  },
  ".txt": { sniff: isText, contentTypes: ["text/plain"] },
  ".csv": {
    sniff: isText,
    contentTypes: ["text/csv", "text/plain", "application/vnd.ms-excel"],
  },
};

export const ALLOWED_EXTENSIONS = Object.keys(KINDS).sort();

/** Browsers send these when they don't know the type; the content check decides then. */
const GENERIC_TYPES = new Set(["", "application/octet-stream"]);

export class DocumentFileError extends Error {
  override name = "DocumentFileError";
}

/** Lower-cased final extension: `payslip.pdf.exe` → `.exe`. */
export function extensionOf(filename: string): string {
  return extname(filename).toLowerCase();
}

/**
 * A name safe to store and to put in a download header: no folders, quotes, backslashes or
 * control characters, at most 200 characters.
 */
export function safeDisplayName(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFKC")
    .replace(/[\p{Cc}"\\]/gu, "")
    .trim();
  return (cleaned || "document").slice(0, 200);
}

/** Refuses anything the store won't keep, with a message for the user. */
export function checkUpload(
  file: { name: string; type: string; size: number },
  bytes: Uint8Array,
  maxBytes: number,
): void {
  const ext = extensionOf(file.name);
  const kind = KINDS[ext];
  if (!ext) throw new DocumentFileError("The file has no extension, so its type is unknown.");
  if (!kind) {
    throw new DocumentFileError(
      `Files of type '${ext}' are not accepted. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`,
    );
  }
  if (bytes.length === 0) throw new DocumentFileError("The file is empty.");
  if (bytes.length > maxBytes) {
    const mb = (n: number) => (n / (1024 * 1024)).toFixed(1);
    throw new DocumentFileError(
      `The file is ${mb(bytes.length)} MB; the limit is ${mb(maxBytes)} MB.`,
    );
  }
  const type = file.type.split(";")[0]!.trim().toLowerCase();
  if (!GENERIC_TYPES.has(type) && !kind.contentTypes.includes(type)) {
    throw new DocumentFileError(`The file's type '${type}' doesn't match its '${ext}' extension.`);
  }
  if (!kind.sniff(bytes.subarray(0, 8192))) {
    throw new DocumentFileError(`The file's content is not a real '${ext}' file.`);
  }
}

/** The storage key `save` gives a document. */
export function storageKey(organizationId: string, documentId: string, ext: string): string {
  return `${organizationId}/${documentId}${ext}`;
}

/**
 * True only for the key written for this exact row. Staying inside the upload folder is not
 * enough: a row must never serve another document's (or company's) file.
 */
export function keyBelongsTo(key: string | null, organizationId: string, documentId: string) {
  if (!key) return false;
  const prefix = `${organizationId}/${documentId}`;
  if (!key.startsWith(prefix)) return false;
  const rest = key.slice(prefix.length);
  return rest === "" || /^\.[a-z0-9]{1,10}$/.test(rest);
}

/** Absolute path of a key, refusing anything that resolves outside the upload folder. */
function pathOf(root: string, key: string): string {
  const base = resolve(root);
  const full = resolve(base, key);
  if (!full.startsWith(base + sep)) {
    throw new DocumentFileError("Refusing a file outside the document store.");
  }
  return full;
}

/** Writes through a temporary file and a rename, so a crash never leaves half a document. */
export function saveFile(root: string, key: string, bytes: Uint8Array): void {
  const full = pathOf(root, key);
  mkdirSync(dirname(full), { recursive: true });
  const partial = `${full}.partial`;
  writeFileSync(partial, bytes);
  renameSync(partial, full);
}

export function readFile(root: string, key: string): Buffer {
  const full = pathOf(root, key);
  if (!existsSync(full)) throw new DocumentFileError("The stored file is missing.");
  return readFileSync(full);
}

export function fileExists(root: string, key: string | null): boolean {
  if (!key) return false;
  try {
    return existsSync(pathOf(root, key));
  } catch {
    return false;
  }
}

/** Best effort: used only to undo a write whose database row was rolled back. */
export function removeFile(root: string, key: string): void {
  try {
    rmSync(pathOf(root, key), { force: true });
  } catch {
    // Nothing to undo.
  }
}
