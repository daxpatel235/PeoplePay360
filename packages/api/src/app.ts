/**
 * The Hono application. Routes live under `/api/v1`; `/health` sits outside it. The same app serves
 * the desktop window (127.0.0.1) and, in Host mode, phones on the office network.
 */
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { LoginRateLimiter } from "./auth/rate-limit.js";
import { clientIp, loadSession, sameOriginWrites } from "./auth/middleware.js";
import {
  DEFAULT_CONFIG,
  systemClock,
  type ApiConfig,
  type AppDeps,
  type AppEnv,
  type Logger,
} from "./context.js";
import { ApiError, errorHandler } from "./errors.js";
import { auditRoutes } from "./routes/audit.js";
import { authRoutes } from "./routes/auth.js";
import { employeeRoutes } from "./routes/employees.js";
import { organizationRoutes } from "./routes/organization.js";
import type { Db } from "@peoplepay360/db";

export interface CreateAppOptions {
  db: Db;
  clock?: AppDeps["clock"];
  config?: Partial<ApiConfig>;
  logger?: Logger;
}

const consoleLogger: Logger = {
  info: () => {},
  error: (message, meta) => console.error(message, meta),
};

function buildApi() {
  return new Hono<AppEnv>()
    .route("/auth", authRoutes)
    .route("/audit-logs", auditRoutes)
    .route("/organization", organizationRoutes)
    .route("/employees", employeeRoutes);
}

/** The route tree, for the typed client (`hc<AppType>`). */
export type ApiRoutes = ReturnType<typeof buildApi>;

export function createApp(options: CreateAppOptions) {
  const config: ApiConfig = { ...DEFAULT_CONFIG, ...options.config };
  const deps: AppDeps = {
    db: options.db,
    clock: options.clock ?? systemClock,
    config,
    logger: options.logger ?? consoleLogger,
    limiter: new LoginRateLimiter(config.loginMaxFailures, config.loginWindowMs),
  };

  const app = new Hono<AppEnv>();
  app.onError(errorHandler(deps.logger));
  app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: "No such endpoint." } }, 404));

  app.use("*", async (c, next) => {
    c.set("deps", deps);
    c.set("auth", null);
    await next();
  });
  app.get("/health", (c) => c.json({ data: { status: "ok" } }));

  app.use("/api/*", secureHeaders({ crossOriginResourcePolicy: "same-origin" }));
  app.use("/api/*", async (c, next) => {
    await next();
    // Salaries and personal data: never cached by the browser or a proxy.
    c.header("Cache-Control", "no-store");
  });
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: config.maxJsonBytes,
      onError: () => {
        throw new ApiError(413, "PAYLOAD_TOO_LARGE", "The request is too large.");
      },
    }),
  );
  app.use("/api/*", clientIp, sameOriginWrites, loadSession);
  app.route("/api/v1", buildApi());
  return app;
}

export type App = ReturnType<typeof createApp>;
