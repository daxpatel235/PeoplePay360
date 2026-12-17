/**
 * Vitest config: runs every `*.test.ts` under packages/ and apps/ in the Node environment.
 * Start it through `npm test` (scripts/test.mjs), which fixes the Windows drive-letter case first.
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.ts"],
    environment: "node",
  },
});
