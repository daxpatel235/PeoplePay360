/**
 * Test helpers: a temporary folder, and a fresh, fully migrated database inside one.
 * Used by the db and api tests; cleanup closes the database and removes the folder.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase, type OpenedDatabase } from "./connection.js";
import { runMigrations } from "./migrate.js";

/** A temporary folder that is removed by `cleanup()`. Close databases first (Windows locks open files). */
export function tempDir(): { path: string; cleanup: () => void } {
  const path = mkdtempSync(join(tmpdir(), "pp360-db-"));
  return { path, cleanup: () => rmSync(path, { recursive: true, force: true }) };
}

/** A fresh, fully migrated database file in a temp folder. */
export function migratedDatabase(): OpenedDatabase & { dir: string; cleanup: () => void } {
  const dir = tempDir();
  const opened = openDatabase(join(dir.path, "test.db"));
  runMigrations(opened, { backupDir: join(dir.path, "backups") });
  return {
    ...opened,
    dir: dir.path,
    cleanup: () => {
      if (opened.sqlite.open) opened.close();
      dir.cleanup();
    },
  };
}
