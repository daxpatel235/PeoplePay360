<!--
ADR 0002: one SQLite file in the user-data folder, opened with better-sqlite3, typed with Drizzle.
Why SQLite fits a single-office desktop app, and how migrations and backups work.
-->
# 0002: SQLite via better-sqlite3 + Drizzle

**Status:** Accepted, 14 Dec 2026

## Context
The app runs on one office PC with no database administrator and no internet. Typical size: tens to a few hundred employees, at most a few thousand rows a month. A few dozen devices may make requests at the same time (check-ins at 9 a.m.).

## Decision
- **SQLite** in a single file in the OS user-data folder (`%APPDATA%\PeoplePay360`).
- **better-sqlite3** (synchronous, the fastest Node driver) with **Drizzle ORM** for typed queries and schema.
- Pragmas on open: `journal_mode=WAL`, `busy_timeout`, `synchronous=NORMAL`, `foreign_keys=ON`. Run `quick_check` at startup.
- **Migrations ship inside the app** and run on start. An automatic backup is taken before each migration.
- Every query is scoped by `organization_id`. Nothing is hard-deleted (archive instead).

## Consequences
- ✅ Zero setup for the customer, and nothing to install or keep running besides the app.
- ✅ Backups are one consistent file (SQLite online backup API), which is easy to encrypt and copy to a USB drive or a replica.
- ✅ WAL lets readers work while one writer writes. That is enough for an office.
- ⚠️ One writer at a time. Heavy payroll runs compute in `worker_threads` and write in one short transaction.
- ⚠️ better-sqlite3 is a native module. It must be rebuilt for Electron's Node version (electron-builder does this).

## Alternatives considered
- **PostgreSQL:** a server to install, update and back up on every customer PC. Too heavy for a small business.
- **node:sqlite (built-in):** still young, and Drizzle support is less mature. Revisit later.
