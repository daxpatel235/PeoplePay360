<!--
Roadmap to the finished product, and the single source of truth for progress.
Decisions, the gate for every step, and Phases 0-8 (core, UI, desktop, setup, offline cloud, release).
-->
# PeoplePay360 — Roadmap to the end

The finished product is an offline HR & payroll desktop app for Windows. It should feel like premium software (VS Code style) and respond quickly. Office devices connect through the "offline cloud": one host PC serves everyone, with no internet needed.
Design background: [docs/OFFLINE_CLOUD.md](docs/OFFLINE_CLOUD.md) · original prompts: [docs/AI_PROMPTS.md](docs/AI_PROMPTS.md) ·
stack: [docs/TECH_STACK.md](docs/TECH_STACK.md) · old code map: [docs/OLD_APP_MAP.md](docs/OLD_APP_MAP.md)

Legend: ✅ done · 🔨 in progress · ⬜ not started · ❓ ask the owner before starting this step

## Decisions (14 Dec 2026)
- **Stack: TypeScript everywhere.**
  - Electron shell; Vite + React UI.
  - Hono + zod server running inside Electron; SQLite through better-sqlite3 + Drizzle.
  *(one language, a server that starts instantly, the same validation rules in UI and server, no PyInstaller)*
- **Deadline: none.** Build it properly as a real product. *(quality first, no shortcuts)*
- **How devices connect:** QR scan on the same Wi-Fi · auto-discover on Wi-Fi · typed join code. No internet access.
  *(works in any office without internet; data never leaves the building)*
- **Where copies are kept:** other office PCs (replicas) + an encrypted USB drive. *(survives a dead PC, a stolen PC or a fire in one room)*
- **Platforms:** Windows first. Code stays portable so macOS/Linux builds can be added later. *(most Indian small businesses run Windows)*

## Gate for every step
All tests green · lint 0 errors · `tsc` clean · build passes · the step's checklist is ticked.
*(every step stays shippable and nothing silently breaks)*

---

## Phase 0: Foundations

### 0.1 Keep the current Python app as the reference ⬜
- [x] Snapshot zip of the original code *(a restore point if anything goes wrong)*
- [x] Old step 1 (backend serves the website) and step 2 (WAL, busy timeout, integrity check) are done in the Python app *(the demo keeps working until the new app reaches the same features)*
- [ ] Keep the Python app runnable until the new app has every feature *(there is always a working demo)*

### 0.2 Version control and project setup ✅
- [x] `git init` on branch `main`, no commits yet (the owner pushes it to the new GitHub repo; commit only when the owner asks) *(history, undo, and CI builds)*
- [x] **npm workspaces** (pnpm isn't installed) declared in root `package.json`: `apps/*`, `packages/*` *(clear boundaries; the payroll engine can be tested on its own)*
- [x] Dev tools installed: TypeScript 6, ESLint 10 + typescript-eslint, Prettier 3, Vitest 5; root configs written *(bugs are caught before users see them)*
- [x] Fix the root `typecheck` script: `tsc -b` → `tsc`; `npm run check` passes
- [x] `packages/shared` created: paise money helpers (`Paise`, `MilliPercent`, parse/format, Indian grouping, half-up `percentOf`/`prorate` via BigInt) + 68 tests. `payroll`, `db`, `api` are created in their Phase 1 steps; `apps/web` and `apps/desktop` in Phase 2/3
- [x] GitHub Actions on Windows (`.github/workflows/ci.yml`): `npm ci` → format check, lint, typecheck, test *(every change is checked automatically)*. First run happens when the owner pushes
- [x] Prettier formats code only; `*.md` docs are in `.prettierignore` so their hand-written style is kept

### 0.3 Write down the model ✅
- [x] Data model, roles, permissions, engine rules, routes and pages scanned into [docs/OLD_APP_MAP.md](docs/OLD_APP_MAP.md) *(nothing is forgotten in the port; no need to re-read the old code)*
- [x] Architecture decision notes ([docs/adr/](docs/adr/README.md)): TypeScript + Electron, SQLite + Drizzle, integer paise, single-host offline cloud, session cookies, npm workspaces *(answers "why did you choose X?" in the viva)*

---

## Phase 1: Core (database, rules, payroll, API)

### 1. Database layer ✅
- [x] Drizzle schema for all 28 tables (`packages/db/src/schema/`). Every root table has `organization_id`; child tables are scoped through a listed parent (tested). CHECK constraints for enums, dates, ranges, non-negative values. History FKs are RESTRICT. Decisions: [ADR 0007](docs/adr/0007-database-schema-conventions.md) *(one company can never see another's data)*
- [x] Money stored as **whole paise** (`*_paise`); percentages `*_milli`; hours/days `*_x100` *(payroll can't be off by a fraction of a rupee)*
- [x] SQLite WAL, busy_timeout, synchronous=NORMAL, foreign keys, startup `quick_check` (`openDatabase`) *(many devices at once; a damaged database is detected early)*
- [x] Migrations built into the app (`runMigrations`): verified `VACUUM INTO` backup before pending migrations, all-or-nothing transaction; CI fails on schema drift *(an upgrade can never destroy data)*
- [x] Indexes on every lookup foreign key and list filter (tested) *(fast lists with thousands of rows)*
- Note: `better-sqlite3` 13 ships N-API prebuilt binaries, so no C++ toolchain is needed and its install script is denied in `allowScripts`. esbuild's install script (drizzle-kit) is approved.

### 2. Shared rules (zod) ✅
- [x] One schema per form/API body (employee, leave, salary rule…) used by both UI and server *(UI and server never disagree)*: `packages/shared/src/schemas/`, zod 4. Decisions: [ADR 0008](docs/adr/0008-shared-zod-schemas.md)
  - Money, % and hours/days travel as decimal text and come out as exact integers; JSON numbers are refused for them.
  - Bodies are strict (`organizationId` and server-owned fields are refused; tested for every schema). Update schemas never apply defaults (tested).
  - Old service-level checks (rule codes, schedule days, correction/refusal reasons) now run in the form too.
- Note: formula *syntax* is checked by the formula parser in step 3.

### 3. Payroll engine (`packages/payroll`, pure TypeScript) ✅
- [x] Ported: the context (working days, employment window, attendance, leave, monthly wage), the rule engine, payslip snapshot, contract resolver, schedule maths, payrun validation, and a hand-written formula language (tokenizer + parser + evaluator, no `eval`; whitelisted functions checked at parse time) *(the heart of the product, testable alone)*. Decisions: [ADR 0009](docs/adr/0009-payroll-engine-port.md)
- [x] **Golden tests:** `golden/generate.py` runs the old Python engine on 500 generated payslips + 4,000 formulas; the new engine matches every line, total, warning, explanation and error, to the paisa *(proves the port is correct)*
- [x] Old-code bugs found on the way are listed in [OLD_APP_MAP §9](docs/OLD_APP_MAP.md): six that change pay are kept until the owner decides (❓ §9.1); eight that only caused errors or crashes are fixed (§9.2)
- [x] `parseFormula`/`validateFormula` ready for the save-time check (wired into the salary-rule service in step 5) *(a bad formula fails on save, not mid-payrun)*
- Moved to step 5 (payrun service): heavy runs in `worker_threads` with progress reporting. The engine is pure, so it can run there unchanged. 500 payslips already compute in well under a second.

### 4. API server (Hono) ✅
`packages/api` (Hono 5). Decisions: [ADR 0010](docs/adr/0010-api-server.md)
- [x] Error format `{error:{code,message,details?}}` and success format `{data}`. Lists are `{data:{items,total,page,pageSize,totalPages}}`. One `classifyError` handler; unknown errors are logged, never leaked *(predictable for UI and tests)*
- [x] zod errors → 422 `VALIDATION_ERROR` with `details.fields[{path,message}]`. Responses format paise/milli/x100 back to decimal text (`format.ts`, ADR 0008) *(forms show the server's message next to the right field)*
- [x] Auth: HttpOnly + SameSite=Strict session cookie (Secure over HTTPS), only the token's SHA-256 is stored, Argon2id, login rate limit (10 per 15 min), 8 h idle / 7 days absolute expiry. Devices list + revoke, password change signs out other devices *(safer than tokens kept in the browser)*
- [x] Cross-site writes refused (`Origin` / `Sec-Fetch-Site`), `Cache-Control: no-store`, secure headers, 1 MiB body limit
- [x] Roles and permissions ported, in one `domain:action` style (`packages/shared/src/permissions.ts`), with the role invariants as tests. `routes.test.ts` lists every route and calls it as every role *(no role escalation)*
- [x] Organization scoping: the organization comes only from the session (`scopeOf`). The audit log is tested across two companies. Every module in step 5 adds its own cross-company tests
- [x] Audit log: append-only, secrets replaced, bank/IFSC/PAN masked, failed sign-ins recorded *(who changed salary, who opened documents)*
- [x] Typed client: `hc<ApiRoutes>`, with a test that proves responses and bodies are typed *(if the API changes, the UI fails to compile instead of breaking for users)*

### 5. Port each module, with its tests 🔨
Each module ships its routes, permission checks (listed in `routes.test.ts`), cross-company tests and audit entries. Old-code bugs found while porting: [OLD_APP_MAP §9.5](docs/OLD_APP_MAP.md).
- [x] Organization: profile, departments, designations, locations (edit and deactivate are new; one headquarters; renames carried to employees; migration 0002)
- [x] Employees: list/search, create, edit, archive/restore, terminate/reactivate, status, 360° overview, payroll history
- [x] Documents and uploads: type checked by content, size limit, storage named from ids, audited download, HR review (statuses unified, migration 0003)
- [ ] Contracts: create, edit, activate, terminate, cancel, duplicate, archive
- [ ] Working schedules: days, weekly hours, duplicate, archive (refused while in use)
- [ ] Attendance: self check-in/out, HR records and corrections, archive
- [ ] Time off: leave types, allocations and balances, requests, approve/refuse by manager routing, cancel
- [ ] Self-service routes (`/me/...`): own profile, attendance, leave, payslips, inbox, own documents
- [ ] Salary structures and rules: formula checked on save (`validateFormula`), rule ordering, duplicate, archive (activating an archived rule is refused)
- [ ] Payruns: eligibility, create, compute (in `worker_threads` with progress), validate, mark paid, cancel
- [ ] Payslips: list, detail, "explain this salary", CSV export · Payments: list, update, CSV template and import
- [ ] Inbox mail and notifications · Onboarding checklist and recruitment (jobs, candidates)
- [ ] Dashboards, reports, the payroll simulator and the anomaly scan
*(feature parity with the Python app; one module at a time keeps the risk low)*

### 6. Demo seed data ⬜
- [ ] Same demo company: 22 employees, 4 payruns, demo users for each role *(the viva demo works out of the box)*

---

## Phase 2: UI on Vite

### 7. Move the UI from Next.js to Vite + React + TanStack Router ⬜
- [ ] Move components (most move unchanged) and use real routes like `/employees/$id` *(removes the static-export workarounds)*
- [ ] Self-hosted fonts, no network calls at build or runtime *(builds and runs fully offline)*

### 8. Data layer ⬜
- [ ] TanStack Query: caching, background refresh, saving with an instant on-screen update *(pages feel instant)*
- [ ] TanStack Table + Virtual for big lists *(5,000 rows scroll smoothly)*
- [ ] Skeleton loaders instead of spinners *(feels faster)*

### 9. Payslips and reports ⬜
- [ ] Payslip as an HTML template → PDF via Electron `printToPDF` *(payslips look as polished as the app)*
- [ ] Excel export (exceljs) *(accountants work in Excel)*

---

## Phase 3: Desktop app and premium feel

### 10. Electron shell ⬜
- [ ] electron-vite project: main, preload and window code *(standard, fast development reloads)*
- [ ] Install Playwright and add a first smoke test against the Electron app (moved here from 0.2) *(end-to-end tests run on the real app)*
- [ ] Security: `contextIsolation`, `sandbox`, no Node in the window, strict CSP, only allow-listed IPC calls *(a bug in a page can't take over the PC)*
- [ ] Single instance, remembered window size/position, splash screen shown in < 0.5 s *(feels like real software)*
- [ ] Data in the OS user-data folder (`%APPDATA%\PeoplePay360`); rotating logs (pino) *(correct place on every OS, easier support)*

### 11. Premium look and behaviour ⬜
- [ ] Custom title bar with Windows 11 Mica background; activity bar + sidebar + tabs *(VS Code-like workspace)*
- [ ] Status bar: `● Host · 3 devices · Last backup 2h ago · DB healthy` *(the state of the offline cloud at a glance)*
- [ ] Ctrl+K command palette and full keyboard shortcuts *(fast for daily users)*
- [ ] Native behaviour: arrow cursor, no text selection on labels, no browser right-click/reload/zoom *(doesn't feel like a website)*
- [ ] Theme follows Windows (light/dark), Segoe UI Variable font, 150–200 ms animations *(polished)*
- [ ] Tray icon, Windows notifications, start with Windows (optional) *(Host keeps serving when the window is closed)*

### 12. Speed budget (automated checks) ⬜
- [ ] Splash < 0.5 s · ready < 3 s · page switch < 200 ms · API < 50 ms · payroll of 500 employees < 10 s *(speed measured instead of guessed)*

---

## Phase 4: Secure setup (protect against misuse)

### 13. First-run setup wizard ❓ ⬜
- [ ] Runs **once**, only on the host PC itself (`127.0.0.1`), and creates the Owner (first Admin) *(nobody can set up a company from a phone)*
- [ ] After setup, the setup routes are **permanently disabled** *(nobody can re-run setup to make themselves Admin)*
- [ ] The Owner sets a password + 4 generated secret words + registers a second factor (Windows Hello and/or security key) *(enough to unlock backups later)*
- [ ] **Recovery kit** shown once: recovery key + QR code, to print and keep in a safe; the Owner must confirm it before continuing *(last way back in if everything else is lost)*
- [ ] Recommend adding a second Admin *(one person leaving can't lock the company out)*
- [ ] Reinstalling over existing data **never resets** anything; it asks to unlock *(reinstalling is not a way in)*
- [ ] Factory reset needs Owner password + second factor + typed confirmation, and wipes the keys *(no accidental or malicious wipe)*
- [ ] Data folder readable only by the Windows user who installed the app *(other Windows accounts on the same PC can't copy the database)*
- ❓ Ask: which second factors do your laptops have (Windows Hello face camera, fingerprint, PIN only)? Will you buy security keys (YubiKey)?

---

## Phase 5: Offline cloud, part 1: connecting devices

### 14. Solo / Host mode ⬜
- [ ] Solo: only this PC (`127.0.0.1`). Host: shares on Wi-Fi (`0.0.0.0`) *(nothing is exposed unless the Admin chooses)*
- [ ] Windows Firewall rule added by the installer for the private network only *(phones can connect; public Wi-Fi is blocked)*
- [ ] Laptop host: prevent sleep while hosting, warn on battery or lid close, phones reconnect automatically *(no surprise disconnects)*

### 15. HTTPS on the office network ⬜
- [ ] Local certificate authority + server certificate for the PC's IPs and name *(passwords and salaries are encrypted over Wi-Fi)*
- [ ] "Trust this PC" page with steps for Android, iPhone and Windows *(no browser warnings after the first setup)*
- [ ] Certificate pinned in the QR code *(the phone checks it is talking to the real host)*

### 16. Connect method 1: QR scan on the same Wi-Fi ⬜
- [ ] Admin opens "Share" → a QR code with address + room + one-time join token + certificate fingerprint *(one scan, nothing to type)*
- [ ] Token expires in 10 minutes and works once *(a photo of the QR is useless later)*

### 17. Connect method 2: auto-discover on Wi-Fi ⬜
- [ ] Host announces itself with mDNS (`_peoplepay360._tcp`) *(other office PCs running the app find it without an IP)*
- [ ] Phones: open `https://<pc-name>.local` where the phone supports it; otherwise use QR *(Android/iPhone browsers support `.local` unevenly)*

### 18. Connect method 3: typed join code ⬜
- [ ] Short code like `PP-4821`, regenerated on demand, rate-limited *(for laptops without a camera; brute force is blocked)*

### 19. Join requests and device pairing ⬜
- [ ] Every new device sends a join request; Admin approves (chooses the role) or rejects *(nobody gets in just by being on the Wi-Fi)*
- [ ] Each approved device gets its own device key; "Devices" page shows online/last seen, with **Revoke** *(a lost phone is cut off in one click)*
- [ ] Employees' devices **never** receive the database, keys or backups *(an employee can't take company data)*

### 20. Phones as an installable app (PWA) ⬜
- [ ] Install to home screen; app files cached *(opens instantly, even on weak Wi-Fi)*
- [ ] Offline outbox: check-in, leave request, document upload are queued with unique IDs and sent when back on Wi-Fi *(nothing is lost; nothing is sent twice)*
- [ ] Money actions (payroll, salary changes) only work live on the host *(no conflicting payroll edits)*

### 21. Live updates ⬜
- [ ] Server-Sent Events: device online, leave approved, payrun finished, backup status *(every screen stays up to date without refreshing)*

---

## Phase 6: Offline cloud, part 2: copies and recovery

### 22. Encryption core ⬜
- [ ] One random **data key** encrypts all backups and copies (AES-256-GCM) *(strong, authenticated encryption)*
- [ ] Data key locked by several **unlock slots**:
  - OS key store (DPAPI) on the host *(automatic daily use)*
  - recovery key *(printed kit)*
  - each Admin's password + secret words via Argon2id with heavy settings *(slow to brute-force)*
  - optional hardware security key (FIDO2 / YubiKey) *(something physical that can't be copied)*
- [ ] Re-lock slots when an Admin's password changes or an Admin is added or removed *(former Admins lose access)*
- [ ] Backups **signed** with the company's own signing key (Ed25519) *(edited or fake backups are rejected on restore)*

### 23. Automatic backups on the host ⬜
- [ ] Daily + before every migration/upgrade; SQLite online backup + uploads → encrypted file; keep 30 *(always a recent, consistent copy)*
- [ ] Backups run only on the host, by the app itself; no backup button for employees *(fully automatic, no human mistakes)*
- [ ] Admin alert if a backup fails or the disk is low *(problems are seen early)*

### 24. Replicas on other office PCs ❓ ⬜
- [ ] Pair a PC as a replica (Admin approval + second factor) *(only trusted PCs hold copies)*
- [ ] Change log with sequence numbers; the replica pulls encrypted chunks and acknowledges each *(a copy that is never more than seconds behind)*
- [ ] Resumable chunked snapshot for the first copy or after a long time off *(works even if a PC was shut down for weeks)*
- [ ] Each change is deleted from the log once every replica has acknowledged it; replicas offline > 30 days are dropped *(no endless growth)*
- [ ] Replica stores the copy **sealed**: the person using that PC can't open it *(a replica PC is not a way to read salaries)*
- [ ] "Devices" page shows each replica's delay and last acknowledgement *(the Admin sees copies are healthy)*
- ❓ Ask: how many replica PCs (2 or 3)? Which roles may host one (Admin and HR only)?

### 25. Promote a replica when the main PC dies ⬜
- [ ] One-click "Become main PC" with unlock (recovery key, or Admin password + words + second factor) *(business continues the same day)*
- [ ] Refused if the old main PC is still online *(never two main PCs; never double payroll)*

### 26. Encrypted USB backup, strict mode ❓ ⬜
- [ ] The whole file is encrypted, with a **random file name** and no company or app name visible *(a lost USB reveals nothing, not even whose it is)*
- [ ] **Only registered drives:** the Admin registers a USB drive once (with password + second factor); other drives are ignored *(an employee can't plug in their own USB to get a copy)*
- [ ] Automatic copy when a registered drive is plugged into the host, verified, then the drive is ejected *(no manual steps to forget or misuse)*
- [ ] Opening a USB backup needs: **Admin password + secret words + a second factor**:
  - Windows Hello face (IR camera) or fingerprint on the PC doing the restore, **or**
  - a hardware security key, **or**
  - the recovery key from the printed kit
  *(two independent proofs; a stolen USB plus a stolen password is still not enough)*
- [ ] Optional deterrent: on every failed unlock, take a webcam photo of the person and save it in the audit log *(you see who tried)*. Employees must be told in the privacy notice (DPDP).
- [ ] Optional **two-person rule**: a restore needs two Admins *(one rogue Admin can't restore old data alone)*
- [ ] Refuse files that aren't signed by this company; warn when restoring a backup **older** than the newest one known *(no fake backups; no secretly rolling back salaries)*
- [ ] Unlocking is slowed down after each wrong attempt *(guessing inside the app becomes useless)*
- [ ] Keep the last N backups on the drive; every copy and restore is audit-logged (who, when, which PC) *(full trail)*
- [ ] Optional outer layer: BitLocker To Go on the drive. Creating it needs Windows Pro; Windows Home can only unlock it. *(two locks: Windows + PeoplePay360)*
- ❓ Ask: how many backups to keep on the USB? Turn on the failed-unlock webcam photo? Turn on the two-person rule?

> **About "scan eyes with the webcam":** a normal webcam can't do a reliable eye or face check. A printed photo or a video on a phone can fool it.
> The safe version of a "camera check" is **Windows Hello face**: it uses an infrared camera with anti-spoofing, and we call it through Windows.
> Even then, a camera check can only be an *extra gate* in our app on a trusted PC. The USB file itself is protected by the encryption, the Argon2id-slowed password and the hardware key.
> Anyone who copies the USB file can bypass our app entirely, so the file's own encryption is what really keeps it safe.

### 27. Restore ⬜
- [ ] Restore screen on the host only: choose a backup → unlock → preview (date, employees, last payrun) → confirm *(no blind restores)*
- [ ] The current data is backed up automatically before a restore *(a restore can be undone)*
- [ ] Monthly "restore drill" reminder: test-restore into a temporary folder and report OK *(proves the backups actually work)*

---

## Phase 7: Features

### 28. Forgot password ⬜
- [ ] Admin reset (temporary password shown once) + forced change *(works with no email/internet)*
- [ ] Self-service reset by email only when SMTP is configured *(optional for offices that have email)*

### 29. Holiday calendar ⬜
- [ ] Holidays reduce working days in payroll and the length of leave; import the official India list *(correct pay and leave)*

### 30. Indian statutory payroll ⬜
- [ ] PF, ESI, Professional Tax (GJ/MH/KA/TN), new-regime TDS; an "India Standard" structure; a demonstration disclaimer *(real-world payroll for Indian companies)*

---

## Phase 8: Production hardening and release

### 31. Security review ⬜
- [ ] Electron security checklist; dependency audit in CI; pinned versions *(known holes are blocked)*
- [ ] Penetration-style tests: data across companies, role escalation, uploads, path traversal, join-token reuse *(proves isolation holds)*
- [ ] Password policy with an offline breached-password list; optional authenticator-app (TOTP) login for Admins *(stronger logins without internet)*

### 32. Reliability ⬜
- [ ] Graceful shutdown; crash recovery; "Export diagnostics" without personal data *(easy support)*
- [ ] Load test: 200 employees checking in within 5 minutes over Wi-Fi *(proves the host can handle a real office)*

### 33. Data protection (India DPDP Act 2023) ⬜
- [ ] Privacy notice on first login; employees can export their own data; ex-employees are anonymised after the retention period; access to salary and ID documents is logged *(legal compliance)*

### 34. Quality ⬜
- [ ] Playwright tests on the real Electron app: login per role, payrun cycle, leave approval, QR join, backup + restore *(the main flows never break)*
- [ ] Phone-size layout check on every employee page *(employees use phones)*

### 35. Installer and updates ⬜
- [ ] electron-builder NSIS installer; uninstall keeps data *(easy install, no data loss)*
- [ ] Auto-update + **offline update file** (signed) for offices without internet *(updates work in an offline office)*
- [ ] Code-signing certificate *(no Windows SmartScreen warning)*
- [ ] Test on a clean Windows PC / VM *(it works beyond the developer's laptop)*

### 36. Release ⬜
- [ ] Version + About page + release notes; upgrade keeps data, backs up and migrates *(safe upgrades)*
- [ ] User manual (employees), admin guide (Owner), troubleshooting (firewall, Wi-Fi, hotspot) *(users can help themselves)*
- [ ] Later: macOS (.dmg, needs an Apple Developer account) and Linux (.AppImage) builds from GitHub Actions *(more customers)*

---

## Viva prep
- [ ] One main database, no peer-to-peer merging *(avoids double pay and overspent leave)*
- [ ] Replicas hold sealed copies; employees never get files or keys
- [ ] Unlock slots, recovery kit, second factor: why there's no OTP (it must work offline)
- [ ] Why Windows Hello instead of a webcam eye scan (spoofing)
- [ ] Why TypeScript everywhere, Electron and SQLite
