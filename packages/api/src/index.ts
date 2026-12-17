/** Public entry point of @peoplepay360/api: createApp, config, clock and error helpers. */
export { createApp, type App, type ApiRoutes, type CreateAppOptions } from "./app.js";
export { DEFAULT_CONFIG, todayIn, type ApiConfig, type Clock, type Logger } from "./context.js";
export { hashPassword } from "./auth/password.js";
export { classifyError, type ErrorBody } from "./errors.js";
