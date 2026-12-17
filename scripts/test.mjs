/**
 * Starts Vitest with the Windows drive letter in upper case (`npm test`, `npm run test:watch`).
 * A lowercase `c:\` working directory (Git Bash, some editor runners) makes Vitest load itself
 * twice, and every test file then fails with "Cannot read properties of undefined (reading 'config')".
 * Arguments are passed through: `npm test -- packages/shared/src/money.test.ts`.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";

let cwd = process.cwd();
if (process.platform === "win32" && /^[a-z]:/.test(cwd)) {
  cwd = cwd[0].toUpperCase() + cwd.slice(1);
}

// The package's bin file; `exports` doesn't list it, so build the path directly.
const vitest = join(cwd, "node_modules", "vitest", "vitest.mjs");
const args = process.argv.slice(2);
const result = spawnSync(process.execPath, [vitest, ...(args.length ? args : ["run"])], {
  cwd,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
