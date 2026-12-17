/**
 * Public entry point of @peoplepay360/api.
 * `createApp`, route types for the typed client, `DEFAULT_CONFIG`, `todayIn`, error helpers,
 * `hashPassword`.
 */
export { createApp, type App, type ApiRoutes, type CreateAppOptions } from "./app.js";
export { DEFAULT_CONFIG, todayIn, type ApiConfig, type Clock, type Logger } from "./context.js";
export { hashPassword } from "./auth/password.js";
export { classifyError, type ErrorBody } from "./errors.js";
