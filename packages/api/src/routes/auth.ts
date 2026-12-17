/**
 * Auth routes (old `routers/auth.py`): sign-in, sign-out, the current user and password change.
 * Also the caller's signed-in devices and revoking one. Registration is replaced by the setup
 * wizard.
 */
import { schema } from "@peoplepay360/db";
import { changePasswordSchema, loginSchema } from "@peoplepay360/shared";
import { and, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { audit } from "../audit.js";
import { burnPasswordCheck, hashPassword, verifyPassword } from "../auth/password.js";
import { currentAuth, requireAuth, scopeOf, SESSION_COOKIE } from "../auth/middleware.js";
import {
  createSession,
  listActiveSessions,
  revokeSession,
  revokeUserSessions,
} from "../auth/sessions.js";
import { authenticate } from "../auth/sessions.js";
import type { AppEnv, AuthContext, Scope } from "../context.js";
import { invalid, notFound, tooManyRequests, unauthenticated } from "../errors.js";
import { jsonBody } from "../http.js";

const { users } = schema;

const WRONG_CREDENTIALS = "Incorrect email or password.";

function isHttps(c: Context<AppEnv>): boolean {
  return new URL(c.req.url).protocol === "https:";
}

export function meOf(auth: AuthContext) {
  return {
    id: auth.userId,
    email: auth.email,
    fullName: auth.fullName,
    organization: { id: auth.organizationId, name: auth.organizationName },
    roles: auth.roles,
    permissions: [...auth.permissions].sort(),
    employeeId: auth.employeeId,
  };
}

export const authRoutes = new Hono<AppEnv>()
  .post("/login", jsonBody(loginSchema), async (c) => {
    const { db, clock, config, limiter } = c.var.deps;
    const { email, password } = c.req.valid("json");
    const ip = c.var.clientIp;

    const wait = limiter.retryAfterSeconds(ip, email, clock.now().getTime());
    if (wait > 0) {
      throw tooManyRequests(
        "Too many failed sign-in attempts. Please wait a few minutes and try again.",
        wait,
      );
    }

    const user = db.select().from(users).where(eq(users.email, email)).get();
    // Same answer, and the same time, for an unknown account and a wrong password.
    if (!user) {
      await burnPasswordCheck(password);
      limiter.recordFailure(ip, email, clock.now().getTime());
      throw unauthenticated(WRONG_CREDENTIALS);
    }
    const scope: Scope = {
      organizationId: user.organizationId,
      userId: user.id,
      actorName: user.fullName,
      ipAddress: ip,
    };
    if (!(await verifyPassword(user.passwordHash, password))) {
      limiter.recordFailure(ip, email, clock.now().getTime());
      audit(
        db,
        scope,
        { action: "auth.login_failed", entityType: "User", entityId: user.id },
        clock.now(),
      );
      throw unauthenticated(WRONG_CREDENTIALS);
    }
    if (!user.isActive) throw unauthenticated("This account is disabled. Ask an administrator.");
    limiter.reset(ip, email);

    const now = clock.now();
    const session = db.transaction((tx) => {
      tx.update(users).set({ lastLoginAt: now }).where(eq(users.id, user.id)).run();
      const created = createSession(
        tx,
        user.id,
        { ipAddress: ip, userAgent: c.req.header("user-agent") ?? null },
        now,
        config,
      );
      audit(tx, scope, { action: "auth.login", entityType: "User", entityId: user.id }, now);
      return created;
    });

    const auth = authenticate(db, session.token, now, config);
    if (!auth) throw unauthenticated("This account can't sign in right now. Ask an administrator.");
    setCookie(c, SESSION_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "Strict",
      secure: isHttps(c),
      path: "/",
      maxAge: Math.floor(config.sessionMaxMs / 1000),
    });
    return c.json({ data: meOf(auth) });
  })

  .post("/logout", requireAuth, (c) => {
    const { db, clock } = c.var.deps;
    const auth = currentAuth(c);
    revokeSession(db, auth.sessionId, clock.now());
    audit(
      db,
      scopeOf(c),
      { action: "auth.logout", entityType: "User", entityId: auth.userId },
      clock.now(),
    );
    deleteCookie(c, SESSION_COOKIE, {
      path: "/",
      secure: isHttps(c),
      httpOnly: true,
      sameSite: "Strict",
    });
    return c.json({ data: { signedOut: true } });
  })

  .get("/me", requireAuth, (c) => c.json({ data: meOf(currentAuth(c)) }))

  /** The caller's signed-in devices, newest activity first. */
  .get("/sessions", requireAuth, (c) => {
    const { db, clock, config } = c.var.deps;
    const auth = currentAuth(c);
    const items = listActiveSessions(db, auth.userId, clock.now(), config).map((s) => ({
      id: s.id,
      current: s.id === auth.sessionId,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
    }));
    return c.json({ data: items });
  })

  /** Signs one of the caller's own devices out. */
  .post("/sessions/:id/revoke", requireAuth, (c) => {
    const { db, clock, config } = c.var.deps;
    const auth = currentAuth(c);
    const id = c.req.param("id");
    const own = listActiveSessions(db, auth.userId, clock.now(), config).some((s) => s.id === id);
    if (!own) throw notFound("Session");
    revokeSession(db, id, clock.now());
    audit(
      db,
      scopeOf(c),
      { action: "auth.session_revoked", entityType: "User", entityId: auth.userId },
      clock.now(),
    );
    return c.json({ data: { revoked: true } });
  })

  /** Changes the caller's password and signs out every other device. */
  .post("/password", requireAuth, jsonBody(changePasswordSchema), async (c) => {
    const { db, clock } = c.var.deps;
    const auth = currentAuth(c);
    const body = c.req.valid("json");
    const user = db
      .select()
      .from(users)
      .where(and(eq(users.id, auth.userId), eq(users.organizationId, auth.organizationId)))
      .get();
    if (!user) throw unauthenticated();
    if (!(await verifyPassword(user.passwordHash, body.currentPassword))) {
      throw invalid("Some fields need attention.", {
        fields: [{ path: "currentPassword", message: "The current password is wrong." }],
      });
    }
    const passwordHash = await hashPassword(body.newPassword);
    const now = clock.now();
    db.transaction((tx) => {
      tx.update(users).set({ passwordHash, updatedAt: now }).where(eq(users.id, user.id)).run();
      revokeUserSessions(tx, user.id, now, auth.sessionId);
      audit(
        tx,
        scopeOf(c),
        { action: "auth.password_changed", entityType: "User", entityId: user.id },
        now,
      );
    });
    return c.json({ data: { changed: true } });
  });
