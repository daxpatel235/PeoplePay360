/**
 * What every request can reach: database, clock, config and logger, and, once signed in, the
 * caller.
 * Config defaults (session lifetimes, sign-in limits, body and upload limits, time zone) and
 * `Scope`.
 */
import type { Db } from "@peoplepay360/db";
import type { Permission, RoleName } from "@peoplepay360/shared";
import type { LoginRateLimiter } from "./auth/rate-limit.js";
import type { ErrorLogger } from "./errors.js";

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** The business date `YYYY-MM-DD` in a time zone (default India), like the old `core/clock.py`. */
export function todayIn(now: Date, timeZone = "Asia/Kolkata"): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export interface ApiConfig {
  /** A session ends after this long without a request. */
  sessionIdleMs: number;
  /** A session ends this long after sign-in, whatever the activity. */
  sessionMaxMs: number;
  /** Failed sign-ins allowed per account (and per device + account) inside the window. */
  loginMaxFailures: number;
  loginWindowMs: number;
  /** Largest JSON body accepted. */
  maxJsonBytes: number;
  /** Business time zone for "today". */
  timeZone: string;
  /** Folder for uploaded documents. The desktop app points it inside its data folder. */
  uploadDir: string;
  /** Largest document upload accepted. */
  maxUploadBytes: number;
}

export const DEFAULT_CONFIG: ApiConfig = {
  sessionIdleMs: 8 * 60 * 60 * 1000,
  sessionMaxMs: 7 * 24 * 60 * 60 * 1000,
  loginMaxFailures: 10,
  loginWindowMs: 15 * 60 * 1000,
  maxJsonBytes: 1024 * 1024,
  timeZone: "Asia/Kolkata",
  uploadDir: "data/uploads",
  maxUploadBytes: 10 * 1024 * 1024,
};

export interface Logger extends ErrorLogger {
  info(message: string, meta?: Record<string, unknown>): void;
}

export interface AppDeps {
  db: Db;
  clock: Clock;
  config: ApiConfig;
  logger: Logger;
  limiter: LoginRateLimiter;
}

/** The signed-in caller. `organizationId` always comes from here, never from the request. */
export interface AuthContext {
  sessionId: string;
  userId: string;
  organizationId: string;
  organizationName: string;
  email: string;
  fullName: string;
  roles: RoleName[];
  permissions: ReadonlySet<Permission>;
  /** The caller's own employee record, for self-service routes. */
  employeeId: string | null;
}

/** The caller's scope, passed to every service. */
export interface Scope {
  organizationId: string;
  userId: string;
  actorName: string;
  ipAddress: string | null;
}

export interface AppEnv {
  Variables: {
    deps: AppDeps;
    auth: AuthContext | null;
    clientIp: string | null;
  };
}
