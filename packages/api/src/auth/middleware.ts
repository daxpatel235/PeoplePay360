/**
 * Request middleware: client address, cross-site write refusal, session loading and permission
 * checks.
 * Routes declare `requireAuth` or `requirePermission(...)`; `scopeOf` gives services the caller's
 * company.
 */
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Permission } from "@peoplepay360/shared";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { AppEnv, AuthContext, Scope } from "../context.js";
import { forbidden, unauthenticated } from "../errors.js";
import { authenticate } from "./sessions.js";

export const SESSION_COOKIE = "pp360_session";

/** The caller's IP. `null` in tests (no socket) or when unknown. */
export const clientIp: MiddlewareHandler<AppEnv> = async (c, next) => {
  let ip: string | null;
  try {
    ip = getConnInfo(c).remote.address ?? null;
  } catch {
    ip = null;
  }
  c.set("clientIp", ip);
  await next();
};

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Refuses state-changing requests from another site. With SameSite=Strict cookies this closes
 * CSRF; checking `Origin` and `Sec-Fetch-Site` too covers older browsers and misconfigurations.
 */
export const sameOriginWrites: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (UNSAFE.has(c.req.method)) {
    const origin = c.req.header("origin");
    const site = c.req.header("sec-fetch-site");
    const expected = new URL(c.req.url).origin;
    if ((origin && origin !== "null" && origin !== expected) || site === "cross-site") {
      throw forbidden("Cross-site requests are not accepted.");
    }
  }
  await next();
};

/** Resolves the session cookie (if any) into `c.var.auth`. Never fails the request by itself. */
export const loadSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  const { db, clock, config } = c.var.deps;
  c.set("auth", token ? authenticate(db, token, clock.now(), config) : null);
  await next();
};

export function currentAuth(c: Context<AppEnv>): AuthContext {
  const auth = c.var.auth;
  if (!auth) throw unauthenticated();
  return auth;
}

/** The caller's scope for services. The organization always comes from the session. */
export function scopeOf(c: Context<AppEnv>): Scope {
  const auth = currentAuth(c);
  return {
    organizationId: auth.organizationId,
    userId: auth.userId,
    actorName: auth.fullName,
    ipAddress: c.var.clientIp,
  };
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  currentAuth(c);
  await next();
};

/** The caller must hold every listed permission. */
export function requirePermission(...needed: Permission[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const auth = currentAuth(c);
    const missing = needed.filter((p) => !auth.permissions.has(p));
    if (missing.length > 0) {
      throw forbidden("You don't have permission to do that.", { missing });
    }
    await next();
  };
}
