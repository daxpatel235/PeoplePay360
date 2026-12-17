<!--
Ready-to-paste prompts for the remaining work, written for an AI coding assistant.
Run modes, backups, joining devices, the Windows build, holidays and Indian statutory payroll (PF, ESI, PT, TDS).
-->
# PeoplePay360: prompts for the remaining work

Paste these into an AI coding assistant (Claude Code, Cursor, Copilot Chat, ...)
that has this repository open. Do them **in order, one per chat or session**,
and check each step works before starting the next.

Always paste **Prompt 0** first in every new chat, then the step's prompt.

---

## How to use the code in this package

1. Unzip `PeoplePay360-updated.zip` (or, in your existing clone, run
   `git am 0001-*.patch 0002-*.patch`).
2. Backend: `cd backend`, create a venv, `pip install -r requirements.txt`,
   `alembic upgrade head`, `python -m app.seed`, `uvicorn app.main:app --reload`.
3. Frontend: `npm install`, `npm run dev`, open http://localhost:3000.
4. Demo logins: `admin@peoplepay360.com` / `Password123!` (see README).
5. Checks: `cd backend && pytest`, then `npm run lint` and `npx tsc --noEmit`.

---

## Target design (what the prompts build)

- **One program, one PC is the main PC.** The database (SQLite) lives on
  that PC. No cloud.
- **Solo mode:** works only on this PC, fully offline.
- **Host mode:** the same program shares over Wi-Fi. Other laptops and
  phones on the same Wi-Fi just open the shown address (or scan the QR
  code) in a browser. They need nothing installed.
- **Rooms = organizations.** Someone on another device asks to join a room
  using a join code; the room's Admin approves and picks their role.
- **Daily automatic backup** on the main PC, keeping the last 30.
- **Windows .exe**, so the demo PC needs no Python or Node.
- Why not peer-to-peer sync between PCs: two PCs editing the same payrun or
  leave balance offline would conflict (double pay, overspent leave). One
  main database avoids conflicts by design. Be ready to explain this in a viva.

---

## Prompt 0: context (paste first, every time)

```
You are working on PeoplePay360, a student HR & payroll project.
- backend/: FastAPI + SQLAlchemy 2 + Alembic + Pydantic 2, SQLite by default.
  Code in backend/app (core/, engines/, models/, routers/, services/), tests in backend/tests (pytest).
- frontend: Next.js 16 + React 19 + TypeScript in src/ (App Router). Role workspaces: /admin, /hr, /hr-payroll, /user.
  API client: src/lib/api.ts. API responses use {"data": ...} and errors {"error": {"code","message"}}.
- Business timezone helpers: backend/app/core/clock.py (local_today, local_now). Never use date.today().
- Permissions are code-owned in backend/app/core/permissions.py and synced to the DB at startup.
Rules:
- Keep changes small and focused on the task. Don't rewrite unrelated code.
- Every new database column/table needs an Alembic migration; `alembic check` must pass.
- Add pytest tests for new backend behaviour. Don't break existing tests.
- After the change run: `cd backend && pytest -q`, `npm run lint`, `npx tsc --noEmit`, and fix all errors.
- Explain at the end what you changed and how to try it.
```

---

## Prompt 1: run as ONE server (website served by the Python backend)

```
Goal: the backend serves the built website, so the whole app runs as one program on one address (http://localhost:8000).

1. Frontend static export:
   - In next.config.ts set output: "export", trailingSlash: true, images: { unoptimized: true }. Keep reactCompiler.
   - Delete the legacy route group src/app/(dashboard) (it duplicates the role workspaces and contains the only dynamic
     route, employees/[id], which static export can't pre-render). First search for links to those old paths
     (/employees, /payruns, /dashboard, /my-payroll, ...) and point them to the role workspace pages instead.
   - Any component using useSearchParams (e.g. PayslipsView) must be wrapped in <Suspense> so the export builds.
   - In src/lib/api.ts, when NEXT_PUBLIC_API_URL is not set, use the relative base "/api/v1" (same origin).
     For `npm run dev`, add .env.development with NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1.
   - `npm run build` must produce the out/ folder with no errors.
2. Backend serving:
   - Add setting FRONTEND_DIST (default: <repo>/out if it exists, else disabled).
   - After all API routes are registered, add a catch-all GET handler (NOT under /api, /docs, /openapi.json, /health)
     that serves: the exact file if it exists; else <path>/index.html; else <path>.html; else out/404.html with status 404.
     Prevent path traversal (resolve and check the path stays inside FRONTEND_DIST).
   - Static assets under /_next/ should get long cache headers; HTML no-cache.
3. Tests: a pytest test that points FRONTEND_DIST at a temp folder with index.html and dashboard/index.html and
   checks "/", "/dashboard", "/dashboard/" serve HTML, "/api/v1/health" still works, and "/../secret" is refused.
Acceptance: after `npm run build`, `uvicorn app.main:app` alone serves the full app on http://localhost:8000 and login works.
```

---

## Prompt 2: app data folder + launcher with Solo and Host modes

```
Goal: a launcher that starts the app for a normal user, in Solo (this PC only) or Host (share on Wi-Fi) mode.

1. Create backend/app/launcher.py (entry point: `python -m app.launcher`):
   - App data folder: %LOCALAPPDATA%\PeoplePay360 on Windows, ~/.peoplepay360 elsewhere. Inside: peoplepay360.db,
     uploads/, backups/, logs/, config.json.
   - config.json stores: mode ("solo"|"host"), port (default 8000), a random JWT secret generated on first run
     (secrets.token_urlsafe(48)) and reused afterwards, and backup settings.
   - Set environment before importing the app: DATABASE_URL=sqlite:///<data>/peoplepay360.db, UPLOAD_DIR, JWT_SECRET_KEY,
     APP_ENV=desktop, FRONTEND_DIST (bundled path), APP_TIMEZONE=Asia/Kolkata.
   - On start: run Alembic migrations programmatically (alembic.command.upgrade with the bundled alembic.ini/script
     location), then start uvicorn in-process. Roles sync already runs at startup.
   - First run with an empty database: open the browser at /signup so the user creates their organization ("room").
     Optional flag --demo seeds demo data (app.seed) instead.
   - Command-line: --mode solo|host, --port, --demo, --no-browser. If the port is busy, pick the next free one.
   - Solo binds 127.0.0.1. Host binds 0.0.0.0.
   - Open the default browser at the local URL when the server is ready.
2. Host mode details:
   - Detect the PC's LAN IPv4 address(es) (ignore 127.x and 169.254.x).
   - Print a clear banner in the console: "Share this address: http://192.168.x.x:8000" and an ASCII QR code
     (use the pure-Python `segno` package).
   - In app/core/config.py treat APP_ENV=desktop as non-development for the secret check (the launcher always
     provides a strong generated secret).
3. API + UI:
   - GET /api/v1/system/share-info (Admin only): mode, local URL, LAN URLs, and a QR code SVG for the first LAN URL.
   - Admin Settings page: a "Sharing" card showing the mode, the address and the QR code, with a note that other
     devices must be on the same Wi-Fi and that Windows may ask to allow the app through the firewall.
4. Tests for: data folder resolution, secret generated once and reused, LAN IP filtering, share-info permission.
Acceptance: `python -m app.launcher --mode host --demo` opens the browser; a phone on the same Wi-Fi can open the
printed address and log in.
```

---

## Prompt 3: automatic daily backups on the main PC

```
Goal: the main PC backs up its data every day automatically and keeps the last 30 backups.

1. backend/app/services/backup_service.py:
   - create_backup(): make a consistent copy of the SQLite database using sqlite3's online backup API
     (source_conn.backup(dest_conn)), never a plain file copy of a live DB. Put the DB copy plus the uploads/ folder
     into one zip: backups/peoplepay360-YYYYMMDD-HHMM.zip (local time from app.core.clock). Write to a temp name, then rename.
   - prune(): keep the newest BACKUP_KEEP (default 30) zips, delete older ones.
   - list_backups(): name, size, created time.
   - Only for SQLite; for other databases return a clear "not supported, use your database's own backups" error.
2. Scheduler: on app startup (if BACKUP_ENABLED, default true for APP_ENV=desktop), start a daemon thread that
   makes a backup immediately if the newest backup is older than 24 hours, then checks every hour. Log success/failure.
   Stop cleanly on shutdown.
3. Admin-only endpoints: GET /api/v1/system/backups, POST /api/v1/system/backups (backup now),
   GET /api/v1/system/backups/{name}/download (validate the name strictly, no path traversal). Audit-log each action.
4. Restore (never while the server is running): launcher flag `--restore <zip>`: stops if the server is running,
   moves the current DB/uploads to backups/before-restore-<timestamp>/, extracts the zip, runs migrations.
5. Admin Settings UI: "Backups" card with the list, a "Backup now" button and download links.
6. Tests: backup contains a readable DB with the same row counts, prune keeps N, download refuses "../x".
```

---

## Prompt 4: join a room from another device, with owner approval

```
Goal: people on other devices can ask to join an organization ("room"); the room's Admin approves and picks the role.

1. Model + migration:
   - Organization gets: sharing_enabled (bool, default false) and join_code (6 chars, letters+digits, regenerable).
   - New JoinRequest: id, organization_id, full_name, email, hashed_password, message, requested_role (optional),
     status PENDING|APPROVED|REJECTED, decided_by_user_id, decided_at, created_at. Unique pending request per (organization, email).
2. Public endpoints (no login, rate-limited like login):
   - GET /api/v1/rooms: names + slugs of organizations with sharing_enabled.
   - POST /api/v1/rooms/{slug}/join-requests: {full_name, email, password, join_code, message}. Wrong code -> 403.
     Refuse if the email is already a user. Hash the password with app.core.security.hash_password.
     Notify every Admin of that org via MailService.
3. Admin endpoints: GET pending requests; POST approve {role: ADMIN|HR_MANAGER|HR_PAYROLL_MANAGER|USER} creates the
   User with that role (and links an existing Employee with the same email if there is one); POST reject {reason}.
   PATCH sharing settings: enable/disable sharing, regenerate join code. Audit-log everything.
4. Frontend:
   - Login page: "Join a room" link -> /join page: choose a room from the list, enter the join code and details,
     submit, then show "Request sent. You can log in after the owner approves."
   - Admin: "Join requests" page (approve with role picker / reject with reason) and a sharing card showing the join
     code with a regenerate button (next to the QR code from Prompt 2).
5. Tests: no code -> refused; wrong code -> 403; duplicate pending -> 409; approve creates a user who can log in
   with the chosen role; reject keeps no user; non-admin can't approve; only rooms with sharing enabled are listed.
```

---

## Prompt 5: build the Windows .exe

```
Goal: a Windows build that runs on a PC without Python or Node installed.

1. Add packaging/peoplepay360.spec (PyInstaller, one-folder mode for fast start):
   - Entry: backend/app/launcher.py. Name: PeoplePay360. Console window ON (it shows the share address and logs).
   - Bundle: the frontend out/ folder, backend/alembic/ and alembic.ini, any reportlab fonts used for payslip PDFs.
   - hiddenimports: uvicorn.logging, uvicorn.loops.auto, uvicorn.protocols.http.auto, uvicorn.protocols.websockets.auto,
     uvicorn.lifespan.on, sqlalchemy.dialects.sqlite, all app.models / app.routers modules (use collect_submodules("app")).
   - The launcher must find bundled files via sys._MEIPASS when frozen.
2. Add build_exe.bat at the repo root that: checks python and node exist; runs `npm ci` and `npm run build`;
   creates backend\.venv-build; installs requirements + pyinstaller; runs pyinstaller with the spec;
   prints the output folder dist\PeoplePay360\. Also add start_dev.bat that starts backend and frontend for development.
3. Add docs/LOCAL_SETUP.md for beginners: how to build, how to run Solo/Host, allowing the Windows Firewall prompt
   (Private networks only), finding backups, restoring a backup, and that college Wi-Fi may block device-to-device
   traffic (use a phone hotspot then).
4. Make sure nothing in the code writes next to the .exe (Program Files is read-only); everything goes to the app data folder.
Acceptance: on a clean Windows PC, double-clicking PeoplePay360.exe opens the app in the browser.
```

---

## Prompt 6 (optional): "Nearby rooms" without typing an address

```
Goal: devices on the same Wi-Fi find the main PC automatically.
- In Host mode, advertise the service with the `zeroconf` package as _peoplepay360._tcp.local. with properties:
  room names, port, version. Stop advertising on shutdown.
- Launcher option --find: browse for _peoplepay360._tcp for 5 seconds, list found hosts, open the chosen one in the browser.
- Keep the printed address and QR code as the fallback (some networks block discovery).
- Test the advertise/browse helpers with zeroconf mocked.
```

---

## Prompt 7 (optional): take a copy / hand over the main PC

```
Goal: move the main database to another PC, or keep a copy, without any syncing.
- "Hand over": on the old main PC an Admin downloads the latest backup (Prompt 3); on the new PC run
  `PeoplePay360.exe --restore <zip> --mode host`; the old PC is switched to Solo mode or stops sharing.
- Add a short guide section for this in docs/LOCAL_SETUP.md and a warning in the UI that only ONE PC should be Host
  for a room at a time (show the room's last backup time and host name in the Sharing card).
- Do NOT implement two-way merging between PCs.
```

---

## Prompt 8: forgot password (works offline)

```
Goal: users can get back into their account without cloud services.
1. Admin reset: on the users/employees admin page, "Reset password" sets a temporary password (shown once) and
   forces the user to change it at next login (add must_change_password to User + migration; the login response
   tells the frontend, which shows a change-password screen before anything else).
2. Self-service (when email is configured): POST /auth/forgot-password {email} always returns 200 (no account enumeration);
   creates a single-use token (store only its SHA-256 hash, 30-minute expiry) and emails a link /reset-password?token=...
   POST /auth/reset-password {token, new_password}. Rate-limit both.
3. Email backends chosen by EMAIL_BACKEND: "console" (default; writes the email to the log, good offline) and
   "smtp" (EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASSWORD, EMAIL_USE_TLS, EMAIL_FROM; works with a Gmail app password).
   Send after the database commit, in a background thread, never inside the request transaction.
4. Frontend: "Forgot password?" link on login, /forgot-password and /reset-password pages, change-password screen.
5. Tests: token single use, expiry, wrong token, enumeration-safe response, admin reset forces change.
```

---

## Prompt 9: holiday calendar

```
Goal: public holidays are not counted as working days (payroll, leave duration, attendance expectations).
1. Model Holiday: id, organization_id, date, name, is_optional (restricted holiday), created_at. Unique (organization_id, date).
   Migration. CRUD endpoints under /api/v1/holidays (read: any employee of the org; write: HR Manager/Admin),
   plus POST /api/v1/holidays/import-india/{year} that adds the official list below (skip dates already present).
2. Use holidays in backend/app/services/schedule_service.py: working_days_in_period(schedule, start, end, holidays=set())
   and expected_hours_for_date / is_working_day must treat a non-optional holiday as a day off. Pass the org's
   holidays from ContextBuilder (payroll) and TimeOffService (leave duration). Optional holidays don't change counts.
3. Frontend: HR "Holidays" page (list by year, add/edit/delete, "Import India holidays for <year>" button) and show
   holidays on the employee leave page date picker hint.
4. Tests: a month with a holiday on a weekday has one fewer working day; leave across a holiday costs one day less;
   weekend holidays change nothing.

Official Central Government gazetted holidays (Delhi/New Delhi offices, DoPT). Some Muslim festival dates are tentative (moon sighting):
2026: 26 Jan Republic Day; 4 Mar Holi; 21 Mar Id-ul-Fitr; 26 Mar Rama Navami; 31 Mar Mahavir Jayanti; 3 Apr Good Friday;
      1 May Buddha Purnima; 27 May Id-ul-Zuha (Bakrid); 26 Jun Muharram; 15 Aug Independence Day; 26 Aug Id-e-Milad;
      4 Sep Janmashtami; 2 Oct Mahatma Gandhi Jayanti; 20 Oct Dussehra; 8 Nov Diwali; 24 Nov Guru Nanak Jayanti; 25 Dec Christmas.
2027 (DoPT O.M. F.No.12/2/2023-JCA dated 16 Jul 2026): 26 Jan Republic Day; 10 Mar Id-ul-Fitr; 23 Mar Holi; 26 Mar Good Friday;
      15 Apr Ram Navami; 19 Apr Mahavir Jayanti; 17 May Id-ul-Zuha (Bakrid); 20 May Buddha Purnima; 16 Jun Muharram;
      15 Aug Independence Day; 15 Aug Milad-un-Nabi (same day, store once with both names); 25 Aug Janmashtami;
      2 Oct Mahatma Gandhi's Birthday; 9 Oct Dussehra; 29 Oct Diwali; 14 Nov Guru Nanak's Birthday; 25 Dec Christmas.
```

---

## Prompt 10: Indian statutory payroll (PF, ESI, professional tax, TDS)

```
Goal: correct Indian statutory deductions as built-in formula functions plus a ready-made salary structure.
Do NOT invent rates: use exactly the figures below, keep them in one file (backend/app/engines/statutory_in.py)
with the effective dates and a source comment, so they're easy to update.

1. Functions callable from salary rule formulas (register them in backend/app/engines/formula.py's whitelist;
   all money as Decimal, rounded half-up to the rupee):
   - pf_wage_ceiling(period_start, period_end): 15000 before 17 Sep 2026, 25000 from 17 Sep 2026
     (S.O. 5109(E), Code on Social Security 2020). For a period containing 17 Sep 2026, weight by days
     (e.g. September 2026: 16/30 at 15000 and 14/30 at 25000).
   - pf_employee(pf_wages) = 12% of min(pf_wages, ceiling). (Contributions above the ceiling are voluntary;
     add an optional flag per employee only if time allows.)
   - pf_employer_eps = 8.33% of min(pf_wages, ceiling); pf_employer_epf = 12% of min(pf_wages, ceiling) - EPS;
     edli = 0.5% of min(pf_wages, ceiling). Employer amounts are CONTRIBUTION rules (not deducted from net pay).
   - esi: applies only if monthly gross wages <= 21000 (25000 for persons with disability).
     esi_employee = 0.75% of gross (0 if average daily wage <= 176); esi_employer = 3.25% of gross.
   - professional_tax(state, monthly_gross, month, gender):
       Gujarat: gross > 12000 -> 200 per month.
       Maharashtra: men: <= 7500 -> 0; 7501-10000 -> 175; > 10000 -> 200 (300 in February).
                    women: <= 25000 -> 0; > 25000 -> 200 (300 in February).
       Karnataka: gross >= 25000 -> 200 per month.
       Tamil Nadu (Greater Chennai Corporation, half-yearly on half-year income): <= 21000 -> 0; 21001-30000 -> 180;
                    30001-45000 -> 425; 45001-60000 -> 930; 60001-75000 -> 1025; > 75000 -> 1250, deducted in
                    September and March (or spread over the 6 months; pick one and document it).
       Any other state -> 0 with a payslip warning "PT not configured for <state>".
   - tds_new_regime_monthly(annual_projected_gross, tax_already_deducted_this_fy, months_remaining):
       FY 2026-27 new regime (no change in Budget 2026): taxable = gross - 75000 standard deduction.
       Slabs: 0-4L 0%; 4-8L 5%; 8-12L 10%; 12-16L 15%; 16-20L 20%; 20-24L 25%; above 24L 30%.
       Rebate: if taxable <= 12,00,000 tax is 0 (rebate up to 60,000); above 12L apply marginal relief
       (tax cannot exceed taxable - 12,00,000).
       Surcharge on tax: >50L 10%, >1Cr 15%, >2Cr 25% (25% is the cap in the new regime), with marginal relief.
       Health & education cess: 4% of (tax + surcharge).
       Monthly TDS = max(0, (annual tax - tax_already_deducted_this_fy)) / months_remaining, rounded.
2. Employee needs a state for PT: use the existing employee state field; add gender if missing (Maharashtra slab).
3. Seed/template: an "India Standard" salary structure: BASIC 50% of monthly wage; HRA 40% of BASIC; SPECIAL = rest;
   GROSS; PF_EMP (deduction), ESI_EMP (deduction), PT (deduction), TDS (deduction); PF_ER_EPS, PF_ER_EPF, EDLI, ESI_ER
   (contributions); NET. Use PF wages = BASIC.
4. Tests with worked examples: PF on 20,000 basic in Oct 2026 = 2,400 (ceiling 25,000) and in Aug 2026 = 1,800;
   ESI on 18,000 gross = 135 employee / 585 employer; ESI on 22,000 gross = 0; Maharashtra man 15,000 in Feb = 300;
   new-regime tax on 15,00,000 gross salary: taxable 14,25,000, tax 93,750 + 4% cess = 97,500; 12,75,000 gross -> 0 tax.
5. Show a note in the UI that statutory figures are for demonstration and must be verified before real payroll.
```

---

## Notes

- These figures were checked in December 2026. Rates change; verify before any real use.
- If a step fails, paste the exact error message back into the same chat and ask it to fix that error only.
