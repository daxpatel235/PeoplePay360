<!--
Start here: what PeoplePay360 is, which docs to read in which order, and where the old app lives.
Working rules (money, scoping, permissions, commits), environment notes and the current state.
-->
# PeoplePay360: start here

An offline HR & payroll **desktop app** for Indian small businesses. It must look and feel like premium software (VS Code style), respond fast, and run with no internet.
One host PC serves the office over Wi-Fi (the "offline cloud"). Phones and laptops join by QR / auto-discovery / join code.

This is a **fresh TypeScript rewrite** of an older Python + Next.js app (the reference). The owner will push this folder to a new GitHub repo.

## Read in this order (and nothing else unless needed)
1. [TODO.md](TODO.md): the roadmap and the single source of truth for progress. Find the first unchecked item and continue from there.
2. [docs/TECH_STACK.md](docs/TECH_STACK.md): the final stack, repo layout and speed targets. Don't change the stack without asking.
3. [docs/OLD_APP_MAP.md](docs/OLD_APP_MAP.md): the old app already scanned (data model, permissions, payroll engine rules, routes, pages, lessons).
   **Use it instead of re-reading the old code.** Open an old file only when porting that exact module (paths are listed in the map).
4. Only when working on Phases 5–6: [docs/OFFLINE_CLOUD.md](docs/OFFLINE_CLOUD.md). Only for statutory payroll and feature specs: [docs/AI_PROMPTS.md](docs/AI_PROMPTS.md).

## Where things are
- This project: `c:\Users\patel\Desktop\PeoplePay360-app`
- Old reference app: `c:\Users\patel\Desktop\PeoplePay360`. Backend: `backend\app` (venv `backend\.venv`, seeded `backend\peoplepay360.db`). Frontend: `src\`.
  Run it with `cd backend; .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000`, then open http://localhost:8000/login (it serves the built `out/`).
- Restore point of the old code: `c:\Users\patel\Desktop\PeoplePay360-snapshot-2026-12-13.zip`

## Working rules
- **Ask the owner** before any step marked ❓ in TODO.md, and before changing a decision in TECH_STACK.md.
- **Never commit or push** unless the owner asks. Never put the owner's email or personal details into external requests.
- After each step: run `npm run check` (lint + typecheck + test). Tick the box in TODO.md and change the step's mark (⬜ → 🔨 → ✅).
- **Every file starts with a header comment** (`/** … */`; a docstring in Python) that says what the file is. Commit messages are built from these headers:
  - Stage the files, then run `npm run commit:describe -- --subject "…" --commit`. That's `scripts/describe-commit.mjs`; preview without committing by leaving out `--commit`.
  - Each commit gets its own subject. Never reuse a generic one.
- Also after each step: update `software.md`, the local developer log (gitignored, never pushed). Record what was built, the problems found and how each was solved, and the features added.
  Then refresh its file catalog (two lines per file, built from the headers) with `npm run commit:describe -- --catalog --write`.
- Port module by module, **with tests**. The payroll engine must match the old Python output to the paisa (golden tests).
- Money is **integer paise**. Round half-up only at line level. Never use floats for money.
- Every DB query is scoped by `organization_id`. Nothing is hard-deleted (archive instead).
- Use one permission naming style (`domain:action`). Keep the role invariants from OLD_APP_MAP §2 as tests.
- Electron security: `contextIsolation`, `sandbox`, no Node in the window, allow-listed IPC, strict CSP.

## Environment notes
- Windows 11 Home, PowerShell + Git Bash. Node **26.13**, npm 11.20. **pnpm and corepack are not available**, so use npm workspaces.
- Installed versions: TypeScript **6.0**, ESLint **10**, typescript-eslint 8.75, Vitest **5.1**, Prettier 3.10. These are newer than most training data, so check the docs and changelogs when unsure (TS 6 deprecates `baseUrl` and `moduleResolution: node`).
- Windows can map `.js` to `text/plain` in the registry. When serving static files, set MIME types explicitly.

## Current state (14 Dec 2026)
- Phase 0 done (except 0.1's ongoing "keep the Python app runnable").
  - Git: `origin` = github.com/daxpatel235/PeoplePay360. The old Python + Next.js app is kept at tag `v1-python`; local `main` builds on top of it.
  - The project is uploaded in parts with `scripts/commit-in-parts.ps1` (one part per run, pushed right after; `-IntervalMinutes` spaces them out).
  - Commits are authored only as the owner (`daxpatel235`, GitHub no-reply email, set in this repo's git config). **No Claude co-author or "Generated with" lines.**
  - `packages/shared` contains the paise money helpers (`src/money.ts`) and 68 tests.
  - CI is in `.github/workflows/ci.yml` (Windows: format check, lint, typecheck, test).
  - ADRs are in `docs/adr/`.
  - Prettier ignores `*.md`.
- Phase 1 step 1 done: `packages/db` (schema, `openDatabase`, `runMigrations`, 1 migration).
  - Shared enums are in `packages/shared/src/enums.ts`.
  - After changing the schema, run `npm run db:generate`.
- Phase 1 step 2 done: zod 4 schemas for every form/API body in `packages/shared/src/schemas/` ([ADR 0008](docs/adr/0008-shared-zod-schemas.md)).
  - JSON is camelCase. Money, % and hours travel as decimal text and come out as paise / milli / x100 integers.
  - Each domain has a field list without defaults: create adds the defaults, update is `.partial()` of the fields (zod keeps defaults inside `.partial()`).
  - Field builders are exported as the `fields` namespace. `RESERVED_VARIABLES` and the rule-code pattern are in `src/payroll-names.ts`.
- Phase 1 step 3 done (16 Dec 2026): `packages/payroll` is the pure engine ([ADR 0009](docs/adr/0009-payroll-engine-port.md)). The API loads the rows and calls `resolveContract` → `computePayslip` → `validatePayrun`.
  - Golden tests: `packages/payroll/golden/generate.py`, run with the old venv's python, writes `payslips.json` + `formulas.json`. The new engine matches all of them. Don't edit the JSON by hand.
  - Old-code bugs: [OLD_APP_MAP §9](docs/OLD_APP_MAP.md). The §9.1 items change pay and are ❓ for the owner.
- Phase 1 step 4 done (16 Dec 2026): `packages/api` (Hono **5**, `@hono/node-server` 2, `@node-rs/argon2`), see [ADR 0010](docs/adr/0010-api-server.md).
  - `createApp({ db, clock, config, logger })`.
  - Routes are chained `new Hono<AppEnv>()` sub-apps (needed for `hc<ApiRoutes>` types). Bodies go through `jsonBody(schema)` / `queryParams(schema)`, responses through `format.ts`.
  - Every new route must be added to `ROUTE_ACCESS` in `packages/api/src/routes.test.ts`, or the coverage test fails.
  - Tests use `setupApi()` (two companies, one user per role, password `Password123!`, `FakeClock`) and `signedIn(ctx, email)`.
  - Permissions: `packages/shared/src/permissions.ts` (`domain:action`). The DB has a new `sessions` table (migration 0001).
- Phase 1 step 5 in progress (17 Dec 2026). Done: organization, employees, documents/uploads.
  - Layout per module: `src/services/<module>.ts` (rules + queries, takes `Db` and `Scope`), `src/routes/<module>.ts` (permissions, zod, response shape), `src/<module>.test.ts`.
  - Shared helpers: `services/common.ts` (search, case-insensitive uniqueness, archive/restore values, half-even divide), `serialize.ts` (employee/contract/payslip shapes), test fixtures `seedDepartment` / `seedEmployee` / `seedContract`.
  - Document files: `storage/documents.ts`, under `config.uploadDir`; only `/api/v1/documents/upload` gets the larger body limit.
  - Migrations 0002 (locations.is_active) and 0003 (document types/statuses).
- `npm run check` passes (5,000+ tests).
- **Next:** contracts → working schedules → attendance → time off → /me self-service → salary structures/rules → payruns/payslips/payments → inbox/notifications → onboarding/recruitment → dashboards.
- Always run tests through `npm test` (`scripts/test.mjs`), never bare `npx vitest`. A lowercase `c:\` working directory (Git Bash, some editor runners) makes Vitest load itself twice, and every file then fails with "Cannot read properties of undefined (reading 'config')". The launcher upper-cases the drive letter first. One file: `npm test -- path/to/file.test.ts`.
- npm 11 blocks dependency install scripts by default. New native or postinstall deps need `npm install-scripts approve <pkg>` (recorded in root `package.json` `allowScripts`).
