/**
 * Public entry point of @peoplepay360/db.
 * Re-exports `openDatabase`, `runMigrations` and the Drizzle `schema` object.
 */
export * from "./connection.js";
export * from "./migrate.js";
export * as schema from "./schema/index.js";
