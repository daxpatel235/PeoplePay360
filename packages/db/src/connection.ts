/**
 * Opens the SQLite database with the app's pragmas and an integrity check before use.
 * WAL, `synchronous=NORMAL`, foreign keys, busy timeout, `quick_check`; refuses a damaged file.
 */
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema/index.js";

export type Schema = typeof schema;
export type Db = BetterSQLite3Database<Schema>;
export type SqliteConnection = Database.Database;

export interface OpenedDatabase {
  /** Raw connection: pragmas, backups, transactions spanning many statements. */
  readonly sqlite: SqliteConnection;
  /** Typed Drizzle client. */
  readonly db: Db;
  close(): void;
}

export interface OpenDatabaseOptions {
  /** How long a writer waits for a lock before failing. Default 5000 ms. */
  busyTimeoutMs?: number;
  /** Open read-only (e.g. to inspect a backup). */
  readonly?: boolean;
  /** Fail instead of creating a new file when it doesn't exist. */
  fileMustExist?: boolean;
}

/** The database file failed `PRAGMA quick_check`. Never write to it; offer a restore. */
export class DatabaseIntegrityError extends Error {
  override name = "DatabaseIntegrityError";
  constructor(readonly problems: string[]) {
    super(`Database integrity check failed: ${problems.slice(0, 5).join("; ")}`);
  }
}

/**
 * Opens the SQLite file with the app's settings and checks it before use:
 * WAL (readers don't block the writer), busy timeout, synchronous=NORMAL (safe with WAL),
 * foreign keys ON, then `quick_check`. Throws `DatabaseIntegrityError` on a damaged file.
 */
export function openDatabase(filename: string, options: OpenDatabaseOptions = {}): OpenedDatabase {
  const { busyTimeoutMs = 5000, readonly = false, fileMustExist = false } = options;
  const sqlite = new Database(filename, { readonly, fileMustExist });
  try {
    sqlite.pragma(`busy_timeout = ${Math.max(0, Math.trunc(busyTimeoutMs))}`);
    if (!readonly) {
      sqlite.pragma("journal_mode = WAL");
      sqlite.pragma("synchronous = NORMAL");
    }
    sqlite.pragma("foreign_keys = ON");
    if (sqlite.pragma("foreign_keys", { simple: true }) !== 1) {
      throw new Error("SQLite refused to enable foreign keys");
    }
    assertHealthy(sqlite);
  } catch (error) {
    sqlite.close();
    throw error;
  }
  const db = drizzle({ client: sqlite, schema });
  return { sqlite, db, close: () => sqlite.close() };
}

/** Runs `PRAGMA quick_check` and throws `DatabaseIntegrityError` unless the result is "ok". */
export function assertHealthy(sqlite: SqliteConnection): void {
  const rows = sqlite.pragma("quick_check") as Array<{ quick_check: string }>;
  const problems = rows.map((r) => r.quick_check).filter((message) => message !== "ok");
  if (problems.length > 0) throw new DatabaseIntegrityError(problems);
}
