/**
 * Public entry point of @peoplepay360/shared, used by the UI, the API and the database package.
 * Re-exports the money and quantity helpers, enums, payroll names, zod schemas and the permission
 * matrix.
 */
export { DecimalError } from "./decimal.js";
export * from "./enums.js";
export * from "./money.js";
export * from "./payroll-names.js";
export * from "./quantity.js";
export * from "./schemas/index.js";
export * from "./permissions.js";
