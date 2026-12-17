<!--
Index of the architecture decision records: short notes on why the big choices were made.
Lists ADRs 0001-0010; a changed decision gets a new record, and history is never edited.
-->
# Architecture decision records

Short notes on **why** the big choices were made. Each one has: context, decision, consequences.
To change a decision, add a new record that supersedes the old one. Don't edit history.

| # | Decision | Status |
|---|---|---|
| [0001](0001-typescript-electron.md) | TypeScript everywhere, inside Electron | Accepted (14 Dec 2026) |
| [0002](0002-sqlite-drizzle.md) | SQLite via better-sqlite3 + Drizzle, migrations built into the app | Accepted (14 Dec 2026) |
| [0003](0003-money-integer-paise.md) | Money as integer paise; half-up rounding at line level | Accepted (14 Dec 2026) |
| [0004](0004-single-host-offline-cloud.md) | One host PC is the only writer; replicas are sealed copies | Accepted (14 Dec 2026) |
| [0005](0005-session-cookies.md) | HttpOnly session cookies + Argon2id instead of JWT in the browser | Accepted (14 Dec 2026) |
| [0006](0006-npm-workspaces-monorepo.md) | One repo with npm workspaces | Accepted (14 Dec 2026) |
| [0007](0007-database-schema-conventions.md) | Database schema conventions and changes from the old app | Accepted (14 Dec 2026) |
| [0008](0008-shared-zod-schemas.md) | Shared zod schemas; camelCase JSON; money as decimal text | Accepted (14 Dec 2026) |
| [0009](0009-payroll-engine-port.md) | Pure payroll engine with Python decimal semantics, proven by golden tests | Accepted (16 Dec 2026) |
| [0010](0010-api-server.md) | API server: envelope, sessions, cross-site protection, permission matrix, scoping | Accepted (16 Dec 2026) |
