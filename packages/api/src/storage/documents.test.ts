/**
 * Tests for document file storage: accepted types and their content signatures, size and name
 * checks, storage keys bound to their row, and paths that can't leave the upload folder.
 */
import { tempDir } from "@peoplepay360/db/test-helpers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkUpload,
  DocumentFileError,
  extensionOf,
  fileExists,
  keyBelongsTo,
  readFile,
  removeFile,
  safeDisplayName,
  saveFile,
  storageKey,
} from "./documents.js";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(
    values.flatMap((v) => (typeof v === "string" ? [...v].map((c) => c.charCodeAt(0)) : [v])),
  );

const SAMPLES = {
  pdf: bytes("%PDF-1.7\n%âãÏÓ\n"),
  png: bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13),
  jpeg: bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16),
  webp: bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "),
  zip: bytes(0x50, 0x4b, 0x03, 0x04, 20, 0),
  ole: bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1),
  text: new TextEncoder().encode("name,amount\nAsha,100\n"),
  exe: bytes("MZ", 0x90, 0, 3, 0),
};

const MB = 1024 * 1024;
const check =
  (name: string, content: Uint8Array, type = "", max = MB) =>
  () =>
    checkUpload({ name, type, size: content.length }, content, max);

describe("upload checks", () => {
  it.each([
    ["scan.pdf", SAMPLES.pdf, "application/pdf"],
    ["photo.PNG", SAMPLES.png, "image/png"],
    ["photo.jpg", SAMPLES.jpeg, "image/jpeg"],
    ["photo.jpeg", SAMPLES.jpeg, ""],
    ["photo.webp", SAMPLES.webp, "image/webp"],
    ["offer.docx", SAMPLES.zip, "application/octet-stream"],
    ["sheet.xlsx", SAMPLES.zip, ""],
    ["old.doc", SAMPLES.ole, "application/msword"],
    ["old.xls", SAMPLES.ole, "application/vnd.ms-excel"],
    ["notes.txt", SAMPLES.text, "text/plain; charset=utf-8"],
    ["pay.csv", SAMPLES.text, "text/csv"],
  ])("accepts a real %s", (name, content, type) => {
    expect(check(name, content, type)).not.toThrow();
  });

  it.each([
    ["no extension", "README", SAMPLES.text, "", "no extension"],
    ["an executable", "setup.exe", SAMPLES.exe, "", "not accepted"],
    ["a double extension ending in .exe", "payslip.pdf.exe", SAMPLES.exe, "", "not accepted"],
    ["a script", "page.html", SAMPLES.text, "text/html", "not accepted"],
    ["an SVG (stored XSS)", "logo.svg", SAMPLES.text, "image/svg+xml", "not accepted"],
    ["a renamed program", "invoice.pdf", SAMPLES.exe, "application/pdf", "not a real"],
    ["a PNG called .jpg", "photo.jpg", SAMPLES.png, "", "not a real"],
    ["a mismatched content type", "scan.pdf", SAMPLES.pdf, "image/png", "doesn't match"],
    ["binary text", "notes.txt", bytes("a", 0, "b"), "", "not a real"],
    ["invalid UTF-8 text", "notes.csv", bytes(0xff, 0xfe, 0x41), "", "not a real"],
    ["an empty file", "scan.pdf", new Uint8Array(0), "", "empty"],
  ])("refuses %s", (_label, name, content, type, message) => {
    expect(check(name, content, type)).toThrow(DocumentFileError);
    expect(check(name, content, type)).toThrow(message);
  });

  it("refuses a file over the limit", () => {
    const big = new Uint8Array(MB + 1);
    big.set(SAMPLES.pdf);
    expect(check("big.pdf", big)).toThrow("1.0 MB; the limit is 1.0 MB");
  });
});

describe("names and keys", () => {
  it("takes only the last extension, lower-cased", () => {
    expect(extensionOf("Scan.PDF")).toBe(".pdf");
    expect(extensionOf("a.pdf.exe")).toBe(".exe");
    expect(extensionOf("README")).toBe("");
  });

  it("makes display names safe for storage and download headers", () => {
    expect(safeDisplayName("../../etc/passwd")).toBe("passwd");
    expect(safeDisplayName("C:\\Users\\x\\Offer Letter.pdf")).toBe("Offer Letter.pdf");
    expect(safeDisplayName('a"b\r\nSet-Cookie: x.pdf')).toBe("abSet-Cookie: x.pdf");
    expect(safeDisplayName("   ")).toBe("document");
    expect(safeDisplayName("x".repeat(300))).toHaveLength(200);
  });

  it("binds a key to its own company and document", () => {
    const key = storageKey("org-a", "doc-1", ".pdf");
    expect(key).toBe("org-a/doc-1.pdf");
    expect(keyBelongsTo(key, "org-a", "doc-1")).toBe(true);
    expect(keyBelongsTo(key, "org-b", "doc-1")).toBe(false);
    expect(keyBelongsTo("org-a/doc-10.pdf", "org-a", "doc-1")).toBe(false);
    expect(keyBelongsTo("org-a/doc-1.pdf/../../x", "org-a", "doc-1")).toBe(false);
    expect(keyBelongsTo(null, "org-a", "doc-1")).toBe(false);
  });
});

describe("files on disk", () => {
  let dir: ReturnType<typeof tempDir>;
  beforeEach(() => {
    dir = tempDir();
  });
  afterEach(() => dir.cleanup());

  it("writes, reads and removes a file", () => {
    saveFile(dir.path, "org/doc.pdf", SAMPLES.pdf);
    expect(fileExists(dir.path, "org/doc.pdf")).toBe(true);
    expect(new Uint8Array(readFile(dir.path, "org/doc.pdf"))).toEqual(SAMPLES.pdf);
    expect(fileExists(dir.path, "org/doc.pdf.partial")).toBe(false);
    removeFile(dir.path, "org/doc.pdf");
    expect(fileExists(dir.path, "org/doc.pdf")).toBe(false);
  });

  it("never reads or writes outside the upload folder", () => {
    expect(() => saveFile(dir.path, "../escape.pdf", SAMPLES.pdf)).toThrow(DocumentFileError);
    expect(() => readFile(dir.path, "../../etc/passwd")).toThrow(DocumentFileError);
    expect(fileExists(dir.path, "../x")).toBe(false);
  });

  it("reports a missing file clearly", () => {
    expect(() => readFile(dir.path, "org/missing.pdf")).toThrow("The stored file is missing.");
  });
});
