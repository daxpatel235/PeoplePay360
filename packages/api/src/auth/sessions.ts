/**
 * Server-side sessions (ADR 0005): the cookie holds 256 random bits, the database only their SHA-256.
 * Create, authenticate (expiry, disabled users and companies), revoke one or all, list a user's devices.
 *
 * A stolen database copy can't sign anyone in. A session ends when it is revoked, after
 * `sessionIdleMs` without requests, or `sessionMaxMs` after sign-in.
 */
import { createHash, randomBytes } from "node:crypto";
import { schema, type Db } from "@peoplepay360/db";
import { permissionsFor, type RoleName } from "@peoplepay360/shared";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import type { ApiConfig, AuthContext } from "../context.js";

const { sessions, users, userRoles, organizations, employees } = schema;

/** Writes to `last_seen_at` at most this often, so reads don't turn into writes. */
const TOUCH_EVERY_MS = 60_000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface NewSession {
  token: string;
  sessionId: string;
  expiresAt: Date;
}

export function createSession(
  db: Db,
  userId: string,
  meta: { ipAddress: string | null; userAgent: string | null },
  now: Date,
  config: ApiConfig,
): NewSession {
  const token = randomBytes(32).toString("base64url");
  const sessionId = hashToken(token);
  const expiresAt = new Date(now.getTime() + config.sessionMaxMs);
  db.insert(sessions)
    .values({
      id: sessionId,
      userId,
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    })
    .run();
  return { token, sessionId, expiresAt };
}

/** Resolves a cookie token to the caller, or `null` if the session is unknown, ended or the account disabled. */
export function authenticate(
  db: Db,
  token: string,
  now: Date,
  config: ApiConfig,
): AuthContext | null {
  if (!token || token.length > 100) return null;
  const sessionId = hashToken(token);
  const row = db
    .select({
      session: sessions,
      user: users,
      organization: {
        id: organizations.id,
        name: organizations.name,
        isActive: organizations.isActive,
      },
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(organizations, eq(organizations.id, users.organizationId))
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)))
    .get();
  if (!row) return null;
  if (now.getTime() - row.session.lastSeenAt.getTime() > config.sessionIdleMs) return null;
  if (!row.user.isActive || !row.organization.isActive) return null;

  if (now.getTime() - row.session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
    db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, sessionId)).run();
  }

  const roles = db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, row.user.id))
    .all()
    .map((r) => r.role as RoleName)
    .sort();
  const employee = db
    .select({ id: employees.id })
    .from(employees)
    .where(
      and(eq(employees.userId, row.user.id), eq(employees.organizationId, row.user.organizationId)),
    )
    .get();

  return {
    sessionId,
    userId: row.user.id,
    organizationId: row.user.organizationId,
    organizationName: row.organization.name,
    email: row.user.email,
    fullName: row.user.fullName,
    roles,
    permissions: permissionsFor(roles),
    employeeId: employee?.id ?? null,
  };
}

export function revokeSession(db: Db, sessionId: string, now: Date): void {
  db.update(sessions)
    .set({ revokedAt: now })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)))
    .run();
}

/** Signs a user out everywhere, optionally keeping the current device. */
export function revokeUserSessions(
  db: Db,
  userId: string,
  now: Date,
  exceptSessionId?: string,
): void {
  const conditions = [eq(sessions.userId, userId), isNull(sessions.revokedAt)];
  if (exceptSessionId) conditions.push(ne(sessions.id, exceptSessionId));
  db.update(sessions)
    .set({ revokedAt: now })
    .where(and(...conditions))
    .run();
}

export function listActiveSessions(db: Db, userId: string, now: Date, config: ApiConfig) {
  return db
    .select()
    .from(sessions)
    .where(
      and(eq(sessions.userId, userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)),
    )
    .all()
    .filter((s) => now.getTime() - s.lastSeenAt.getTime() <= config.sessionIdleMs)
    .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
}
