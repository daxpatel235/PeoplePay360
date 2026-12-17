<!--
ADR 0001: TypeScript for UI, server, payroll engine and desktop shell, inside Electron.
Why the Python + Next.js version was replaced, and what that costs and gains.
-->
# 0001: TypeScript everywhere, inside Electron

**Status:** Accepted, 14 Dec 2026

## Context
The first version was Python (FastAPI) + Next.js. Shipping it as a desktop app meant bundling Python with PyInstaller, starting a separate server process, and keeping two languages' validation rules in sync. Next.js static export also needed workarounds for dynamic routes such as `/employees/[id]`.
The product must feel like premium desktop software (VS Code style), start fast, and work with no internet. Phones on the office Wi-Fi must reach the same app.

## Decision
- **One language: TypeScript** for UI, server, payroll engine and desktop shell.
- **Electron** is the desktop shell. The **Hono** server runs inside the Electron main process and serves both the window and phones on the LAN.
- **Vite + React + TanStack Router** for the UI. The old React components are reused.
- **zod** schemas live in `packages/shared` and are used by both the UI and the server.

## Consequences
- ✅ No PyInstaller and no second runtime. The server starts in the same process, so cold start is fast.
- ✅ UI and server can't disagree on validation, because they share one schema. Hono's typed client turns API changes into compile errors.
- ✅ Electron is mature for Windows, macOS and Linux, and gives native menus, a tray icon, `printToPDF`, `safeStorage` (DPAPI) and auto-update.
- ⚠️ Larger installer (~100 MB). Accepted: installer size doesn't matter for this product.
- ⚠️ The payroll engine must be re-ported from Python. Golden tests against the old Python output prove that it matches to the paisa.
- ⚠️ Electron must be locked down: `contextIsolation`, `sandbox`, no Node in the window, allow-listed IPC, strict CSP.

## Alternatives considered
- **Keep Python + PyInstaller:** two languages, slow start, fragile packaging.
- **Tauri (Rust):** smaller installer, but a third language, and the Node ecosystem (better-sqlite3, Argon2, mDNS) would run as a sidecar process anyway.
