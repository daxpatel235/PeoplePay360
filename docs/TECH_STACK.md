<!--
The final tech stack (decided 14 Dec 2026): TypeScript, Electron, Hono, SQLite + Drizzle, Vite + React.
Repository layout and the speed targets the app is checked against.
-->
# Tech stack (final, decided 14 Dec 2026)

**TypeScript everywhere, inside Electron.** One language. The server for phones runs inside the desktop app. SQLite is the database.

Goals: a premium desktop feel like VS Code (not a website), fast responses, fully offline. Installer size doesn't matter. Windows first; keep the code portable to macOS and Linux.

| Layer | Choice | Notes |
|---|---|---|
| Package manager | **npm workspaces** | pnpm isn't installed, and Node 26 has no corepack |
| Runtime (dev) | Node 26.13, npm 11.20 | Electron bundles its own Node |
| Language | **TypeScript 6** (strict, `noUncheckedIndexedAccess`) | TS 6 deprecates `baseUrl`, `moduleResolution: node`, ES5 targets. Use `moduleResolution: bundler` |
| Lint / format | ESLint 10 (flat config) + typescript-eslint 8, Prettier 3 | |
| Tests | **Vitest 5** (unit), **Playwright** (end-to-end against the Electron app) | |
| Desktop shell | **Electron** + **electron-vite** + **electron-builder** (NSIS) + electron-updater | `contextIsolation` + `sandbox`, no Node in the window, allow-listed IPC, strict CSP |
| UI | **React 19 + Vite + TanStack Router / Query / Table / Virtual** | Reuse the old components (shadcn + @base-ui/react, Tailwind 4, lucide, framer-motion, sonner, react-hook-form + zod) |
| Server (window + LAN phones) | **Hono** on Node (`@hono/node-server`) + **zod** validation + Hono typed RPC client | REST URLs under `/api/v1`, `{data}` / `{error:{code,message}}` envelope |
| Database | **SQLite** via **better-sqlite3** + **Drizzle ORM** (migrations built into the app) | WAL, busy_timeout, synchronous=NORMAL, foreign keys, startup `quick_check` |
| Money | **Integer paise** in the database and API; exact decimal (decimal.js) inside the formula evaluator | Half-up rounding at line level |
| Shared rules | `packages/shared`: zod schemas, enums, permission matrix, money helpers | Used by both UI and server |
| Payroll engine | `packages/payroll`: pure TS, no I/O; runs in `worker_threads` for big payruns | Golden tests against the old Python output |
| Auth | HttpOnly session cookies, **Argon2id** (`@node-rs/argon2`), login rate limit | Sessions table; revoke per device |
| Realtime | Server-Sent Events | Device online, approvals, payrun progress, backup status |
| Crypto | Node `crypto` (AES-256-GCM, Ed25519, X.509 for the local CA), Electron `safeStorage` (DPAPI / Keychain / libsecret), Shamir 2-of-3 optional | Unlock slots: OS store, recovery key, Admin password + words, FIDO2 key |
| Second factor | Windows Hello (face IR / fingerprint / PIN) via a native module, FIDO2 security keys | Not a plain-webcam eye scan (photos can fool it) |
| LAN | QR (`qrcode`), mDNS (`bonjour-service`), join code; HTTPS with a local CA | No internet access by design |
| Phones | Same React app as a **PWA** (service worker, IndexedDB outbox) | |
| PDF / Excel | HTML template → Electron `printToPDF`; `exceljs` | |
| Logs | pino + rotation in the user-data folder | |
| CI | GitHub Actions (windows-latest; mac/linux later) | |

## Repository layout
```
PeoplePay360-app/
├─ apps/
│  ├─ desktop/     Electron main + preload (electron-vite), starts the Hono server
│  └─ web/         Vite + React UI (served to the Electron window and to phones)
├─ packages/
│  ├─ shared/      zod schemas, enums, permissions, money helpers
│  ├─ payroll/     pure payroll engine + formula evaluator + validation
│  ├─ db/          Drizzle schema, migrations, SQLite setup
│  └─ api/         Hono routes and services (uses db + payroll + shared)
├─ docs/           TECH_STACK, OLD_APP_MAP, OFFLINE_CLOUD, adr/
└─ TODO.md         the roadmap (single source of truth for progress)
```

## Speed targets (to be checked automatically)
| Action | Target |
|---|---|
| Splash shown | < 0.5 s |
| App ready (cold start) | < 3 s |
| Page switch | < 200 ms |
| API response | < 50 ms |
| One payslip PDF | < 1 s |
| Payroll for 500 employees | < 10 s |
