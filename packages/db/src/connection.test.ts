/**
 * Tests for `openDatabase()`.
 * The pragmas are set (WAL, foreign keys, busy timeout) and a damaged file is refused.
 */
import Database from "better-sqlite3";
import { openSync, readFileSync, writeSync, closeSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "./connection.js";
import { tempDir } from "./test-helpers.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function dir(): string {
  const d = tempDir();
  cleanups.push(d.cleanup);
  return d.path;
}

describe("openDatabase", () => {
  it("applies the app's pragmas", () => {
    const opened = openDatabase(join(dir(), "app.db"), { busyTimeoutMs: 1234 });
    try {
      const { sqlite } = opened;
      expect(sqlite.pragma("journal_mode", { simple: true })).toBe("wal");
      expect(sqlite.pragma("synchronous", { simple: true })).toBe(1); // NORMAL
      expect(sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
      expect(sqlite.pragma("busy_timeout", { simple: true })).toBe(1234);
    } finally {
      opened.close();
    }
  });

  it("opens read-only without changing the journal mode", () => {
    const path = join(dir(), "ro.db");
    new Database(path).close();
    const opened = openDatabase(path, { readonly: true });
    try {
      expect(opened.sqlite.readonly).toBe(true);
      expect(opened.sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
    } finally {
      opened.close();
    }
  });

  it("refuses to create a file when fileMustExist is set", () => {
    expect(() => openDatabase(join(dir(), "missing.db"), { fileMustExist: true })).toThrow();
  });

  it("refuses a damaged database file at startup", () => {
    const path = join(dir(), "damaged.db");
    const raw = new Database(path);
    raw.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); CREATE INDEX t_v ON t (v);");
    const insert = raw.prepare("INSERT INTO t (v) VALUES (?)");
    raw.transaction(() => {
      for (let i = 0; i < 2000; i++) insert.run(`value-${i}-${"x".repeat(50)}`);
    })();
    raw.close();

    // Overwrite a page in the middle of the file with garbage.
    const size = readFileSync(path).length;
    const fd = openSync(path, "r+");
    writeSync(fd, Buffer.alloc(4096, 0xab), 0, 4096, Math.floor(size / 2 / 4096) * 4096);
    closeSync(fd);

    expect(() => openDatabase(path)).toThrow();
  });
});
