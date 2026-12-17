/** drizzle-kit config: where the schema lives and where generated SQLite migrations are written. */
import { defineConfig } from "drizzle-kit";

// `npm run db:generate` turns schema changes into a new SQL migration in ./drizzle.
// Migrations are committed and shipped with the app; never edit one that has been released.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
