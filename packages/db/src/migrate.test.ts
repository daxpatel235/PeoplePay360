/**
 * Tests for `runMigrations()`.
 * Backup before pending migrations, all-or-nothing on failure, nothing to do on an up-to-date file.
 */
import Database from "better-sqlite3";
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "./connection.js";
import { countPendingMigrations, MIGRATIONS_FOLDER, runMigrations } from "./migrate.js";
import { tempDir } from "./test-helpers.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function setup() {
  const dir = tempDir();
  const opened = openDatabase(join(dir.path, "app.db"));
  cleanups.push(() => {
    if (opened.sqlite.open) opened.close();
    dir.cleanup();
  });
  return { dir: dir.path, opened, backupDir: join(dir.path, "backups") };
}

interface Journal {
  entries: Array<{ idx: number; version: string; when: number; tag: string; breakpoints: boolean }>;
}

/** Copies the real migrations and appends one more, as a future app version would. */
function migrationsPlus(dir: string, tag: string, sql: string): string {
  const folder = join(dir, "migrations");
  cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
  const journalPath = join(folder, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as Journal;
  const last = journal.entries.at(-1);
  if (!last) throw new Error("No migrations found");
  journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1000, tag });
  writeFileSync(journalPath, JSON.stringify(journal));
  writeFileSync(join(folder, `${tag}.sql`), sql);
  return folder;
}

function tableNames(sqlite: Database.Database): string[] {
  return (
    sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all() as Array<{ name: string }>
  ).map((r) => r.name);
}

describe("runMigrations", () => {
  it("creates every table on a new database, without a backup", () => {
    const { opened, backupDir } = setup();
    const result = runMigrations(opened, { backupDir });
    expect(result.applied).toBeGreaterThanOrEqual(1);
    expect(result.backupPath).toBeNull();
    expect(existsSync(backupDir)).toBe(false);
    expect(tableNames(opened.sqlite)).toEqual(
      expect.arrayContaining(["organizations", "users", "employees", "payslips", "payslip_lines"]),
    );
  });

  it("does nothing when the database is up to date", () => {
    const { opened, backupDir } = setup();
    runMigrations(opened, { backupDir });
    expect(countPendingMigrations(opened.sqlite, MIGRATIONS_FOLDER)).toBe(0);
    expect(runMigrations(opened, { backupDir })).toEqual({ applied: 0, backupPath: null });
  });

  it("backs up existing data before applying a new migration", () => {
    const { dir, opened, backupDir } = setup();
    runMigrations(opened, { backupDir });
    opened.sqlite
      .prepare(
        "INSERT INTO organizations (id, name, slug, created_at, updated_at) VALUES (?, ?, ?, 0, 0)",
      )
      .run("org-1", "Demo Co", "demo");

    const folder = migrationsPlus(
      dir,
      "0099_add_widgets",
      "CREATE TABLE `widgets` (`id` text PRIMARY KEY NOT NULL);",
    );
    const result = runMigrations(opened, {
      backupDir,
      migrationsFolder: folder,
      now: () => new Date("2026-12-14T10:20:30.456Z"),
    });

    expect(result.applied).toBe(1);
    expect(result.backupPath).toBe(join(backupDir, "pre-migration-2026-12-14T10-20-30-456Z.db"));
    expect(tableNames(opened.sqlite)).toContain("widgets");

    // The backup holds the data as it was, before the new migration.
    const backup = new Database(result.backupPath ?? "", { readonly: true });
    try {
      expect(backup.prepare("SELECT slug FROM organizations").all()).toEqual([{ slug: "demo" }]);
      expect(tableNames(backup)).not.toContain("widgets");
    } finally {
      backup.close();
    }
  });

  it("rolls back a failing migration completely", () => {
    const { dir, opened, backupDir } = setup();
    runMigrations(opened, { backupDir });
    const folder = migrationsPlus(
      dir,
      "0099_broken",
      "CREATE TABLE `half_done` (`id` text PRIMARY KEY NOT NULL);\n--> statement-breakpoint\nTHIS IS NOT SQL;",
    );

    expect(() => runMigrations(opened, { backupDir, migrationsFolder: folder })).toThrow();
    expect(tableNames(opened.sqlite)).not.toContain("half_done");
    expect(countPendingMigrations(opened.sqlite, folder)).toBe(1);
  });
});
