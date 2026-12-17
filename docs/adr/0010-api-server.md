<!--
ADR 0010: API server conventions: createApp with injected deps, { data } / { error } envelopes.
Sessions, cross-site protection, domain:action permissions, the route-access test and company scoping.
-->
# 0010: API server conventions

**Status:** Accepted, 16 Dec 2026

## Context
Step 4 builds `packages/api`: the Hono server that runs inside the desktop app and, in Host mode, serves phones on the office network. It replaces the old FastAPI app's auth (JWT in `sessionStorage`), its permission strings (two naming styles side by side), and its per-router error handling.

## Decision
**Shape**
- `createApp({ db, clock?, config?, logger? })` returns a Hono app. All dependencies are passed in, so tests use a temp database and a fake clock. Routes live under `/api/v1`; `/health` sits outside it.
- Success is `{ data }`. Lists are `{ data: { items, total, page, pageSize, totalPages } }`.
- Errors are `{ error: { code, message, details? } }`, produced by one handler (`classifyError`):
  - `ApiError` passes through as it is.
  - zod errors → 422 `VALIDATION_ERROR` with `details.fields[{ path, message }]`.
  - Payroll engine errors keep the old codes and statuses.
  - SQLite constraint errors become 409/422 without SQL text.
  - Anything else → 500 `INTERNAL_ERROR`, logged with the stack but never sent to the client.
- Bodies and query strings go through the shared zod schemas (`jsonBody`, `queryParams`). The typed client (`hc<ApiRoutes>`) sees the schema *input* (decimal text) and handlers get the *output* (integers). Responses format integers back to text through `format.ts`.

**Sessions** (ADR 0005, made concrete)
- 256-bit random token in the `pp360_session` cookie: HttpOnly, SameSite=Strict, Path=/, and Secure over HTTPS. Only its SHA-256 is stored in `sessions`.
- Lifetime: **8 hours idle** (the old app's token lifetime) and **7 days absolute**, both configurable. `last_seen_at` is written at most once a minute.
- Disabling a user or an organization ends their sessions immediately. Changing a password signs out every other device. Users can list and revoke their own devices.
- Sign-in: Argon2id (19 MiB, t=2, p=1). The same message and timing for an unknown account and a wrong password. A disabled account is told so only after the right password. At most 10 failures per 15 minutes, per account and per device + account. Failed attempts on real accounts are audit-logged.

**Cross-site protection:** writes (`POST/PUT/PATCH/DELETE`) are refused with 403 when `Origin` is another origin, or when `Sec-Fetch-Site` is `cross-site`. Together with SameSite=Strict this closes CSRF. API responses carry `Cache-Control: no-store` and Hono's secure headers. JSON bodies are capped at 1 MiB.

**Permissions:** one style, `domain:action`, in `packages/shared/src/permissions.ts`, with the old role invariants as tests. Routes declare `requireAuth` or `requirePermission(...)`. `routes.test.ts` lists every route with its access rule and fails when a new route is not listed. It also calls each route as every role: anonymous → 401, missing permission → 403.

**Scoping:** the organization always comes from the session (`scopeOf(c)`), never from the request. Services take a `Scope` and filter by it. Each module's tests include a second company whose rows must stay invisible and unchangeable.

## Consequences
- A route can't be added without deciding who may call it.
- The desktop window and phones use the same cookie flow. HTTPS for phones (step 15) only flips `Secure` on.
- Session checks cost one indexed lookup per request, which is negligible for an office.
