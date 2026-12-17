<!--
ADR 0006: one repository with npm workspaces: packages/{shared,payroll,db,api} and apps/{web,desktop}.
Why npm workspaces (pnpm and corepack aren't available) and the package boundaries it makes visible.
-->
# 0006: One repo with npm workspaces

**Status:** Accepted, 14 Dec 2026

## Context
The code has clear parts that must stay separate: the pure payroll engine, the database layer, the API, the UI and the desktop shell. pnpm isn't installed on the development machine, and Node 26 no longer ships corepack.

## Decision
- One repository using **npm workspaces**: `packages/{shared,payroll,db,api}` and `apps/{web,desktop}`.
- Packages export their TypeScript source directly (`"exports": "./src/index.ts"`). Vite and electron-vite compile them, so there is no separate build step per package.
- One root `tsconfig.json` (strict, `noEmit`), one ESLint flat config, one Vitest config. `npm run check` = lint + typecheck + test, also in CI on Windows.

## Consequences
- ✅ Boundaries are visible in imports. `packages/payroll` has no I/O and can be tested on its own.
- ✅ One `npm ci` and one lockfile.
- ⚠️ If a package ever needs to be published or used without a bundler, it will need its own build step.
