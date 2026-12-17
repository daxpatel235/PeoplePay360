/**
 * Tests for sign-in, sessions and request hardening.
 * Cookies, rate limit, expiry, devices, password change and cross-site refusal.
 */
import { schema } from "@peoplepay360/db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client, PASSWORD, setupApi, signedIn, type TestContext } from "./test-helpers.js";

let ctx: TestContext;
beforeEach(async () => {
  ctx = await setupApi();
});
afterEach(() => ctx.cleanup());

const HOUR = 60 * 60 * 1000;

describe("sign-in", () => {
  it("signs in, sets a hardened session cookie and returns the caller", async () => {
    const client = new Client(ctx.app);
    const res = await client.login(ctx.companyA.users.HR_MANAGER.email);
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^pp360_session=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain("Secure"); // plain http on 127.0.0.1; HTTPS comes in step 15
    const me = res.body!.data as {
      roles: string[];
      permissions: string[];
      organization: { name: string };
    };
    expect(me.roles).toEqual(["HR_MANAGER"]);
    expect(me.permissions).toContain("timeoff:approve");
    expect(me.permissions).not.toContain("payrun:compute");
    expect(me.organization.name).toBe("Alpha Traders");
  });

  it("sets Secure on the cookie over HTTPS", async () => {
    const res = await ctx.app.request("https://office.local/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://office.local" },
      body: JSON.stringify({ email: ctx.companyA.users.USER.email, password: PASSWORD }),
    });
    expect(res.headers.get("set-cookie")).toContain("Secure");
  });

  it("gives the same answer for an unknown account and a wrong password", async () => {
    const client = new Client(ctx.app);
    const unknown = await client.login("nobody@alpha.test");
    const wrong = await client.login(ctx.companyA.users.USER.email, "wrong-password");
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(unknown.body).toEqual({
      error: { code: "UNAUTHENTICATED", message: "Incorrect email or password." },
    });
  });

  it("logs failed sign-ins for real accounts in the audit log", async () => {
    await new Client(ctx.app).login(ctx.companyA.users.USER.email, "wrong-password");
    const rows = ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, "auth.login_failed"))
      .all();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.organizationId).toBe(ctx.companyA.id);
  });

  it("matches emails case-insensitively", async () => {
    const res = await new Client(ctx.app).login(ctx.companyA.users.USER.email.toUpperCase());
    expect(res.status).toBe(200);
  });

  it("refuses a disabled account, but only after the right password", async () => {
    ctx.db
      .update(schema.users)
      .set({ isActive: false })
      .where(eq(schema.users.id, ctx.companyA.users.USER.id))
      .run();
    const client = new Client(ctx.app);
    expect((await client.login(ctx.companyA.users.USER.email, "wrong")).body).toMatchObject({
      error: { message: "Incorrect email or password." },
    });
    expect((await client.login(ctx.companyA.users.USER.email)).body).toMatchObject({
      error: { message: "This account is disabled. Ask an administrator." },
    });
  });

  it("rate-limits failed attempts per account, then lets them through after the window", async () => {
    const client = new Client(ctx.app);
    const email = ctx.companyA.users.ADMIN.email;
    for (let i = 0; i < 10; i++) expect((await client.login(email, "wrong")).status).toBe(401);
    const blocked = await client.login(email); // even the right password waits
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({
      error: { code: "RATE_LIMITED", details: { retryAfterSeconds: 900 } },
    });
    ctx.clock.advance(15 * 60 * 1000 + 1);
    expect((await client.login(email)).status).toBe(200);
  });

  it("validates the body with the shared schema", async () => {
    const res = await new Client(ctx.app).post("/api/v1/auth/login", {
      email: "not-an-email",
      password: "",
    });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    const fields = (res.body!.error as { details: { fields: { path: string }[] } }).details.fields;
    expect(fields.map((f) => f.path).sort()).toEqual(["email", "password"]);
  });

  it("rejects malformed JSON and oversized bodies", async () => {
    const client = new Client(ctx.app);
    expect((await client.post("/api/v1/auth/login", "{oops")).status).toBe(400);
    const huge = await client.post("/api/v1/auth/login", {
      email: "a@b.co",
      password: "x".repeat(2_000_000),
    });
    expect(huge.status).toBe(413);
    expect(huge.body).toMatchObject({ error: { code: "PAYLOAD_TOO_LARGE" } });
  });
});

describe("sessions", () => {
  it("needs a session for /me and ends it on sign-out", async () => {
    const anonymous = new Client(ctx.app);
    expect((await anonymous.get("/api/v1/auth/me")).status).toBe(401);

    const client = await signedIn(ctx, ctx.companyA.users.USER.email);
    const cookie = client.cookie;
    expect((await client.get("/api/v1/auth/me")).status).toBe(200);
    expect((await client.post("/api/v1/auth/logout")).status).toBe(200);
    expect(client.cookie).toBeNull(); // the cookie was cleared

    const replay = new Client(ctx.app);
    replay.cookie = cookie; // a copy of the old cookie is worthless now
    expect((await replay.get("/api/v1/auth/me")).status).toBe(401);
  });

  it("ends after the idle time and after the absolute lifetime", async () => {
    const client = await signedIn(ctx, ctx.companyA.users.USER.email);
    ctx.clock.advance(8 * HOUR + 1);
    expect((await client.get("/api/v1/auth/me")).status).toBe(401);

    const busy = await signedIn(ctx, ctx.companyA.users.USER.email);
    for (let i = 0; i < 7 * 4; i++) {
      ctx.clock.advance(6 * HOUR); // active every 6 hours: never idle
      const status = (await busy.get("/api/v1/auth/me")).status;
      expect(status).toBe(i < 7 * 4 - 1 ? 200 : 401); // but 7 days is the limit
    }
  });

  it("stores only a hash of the token", async () => {
    const client = await signedIn(ctx, ctx.companyA.users.USER.email);
    const token = client.cookie!.split("=")[1]!;
    const rows = ctx.db.select().from(schema.sessions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.id).not.toContain(token);
  });

  it("ends every session of a disabled user at once", async () => {
    const client = await signedIn(ctx, ctx.companyA.users.USER.email);
    ctx.db
      .update(schema.users)
      .set({ isActive: false })
      .where(eq(schema.users.id, ctx.companyA.users.USER.id))
      .run();
    expect((await client.get("/api/v1/auth/me")).status).toBe(401);
  });

  it("lists the caller's devices and revokes one, but never someone else's", async () => {
    const phone = await signedIn(ctx, ctx.companyA.users.USER.email);
    const laptop = await signedIn(ctx, ctx.companyA.users.USER.email);
    const other = await signedIn(ctx, ctx.companyA.users.ADMIN.email);

    const list = (await laptop.get("/api/v1/auth/sessions")).body!.data as {
      id: string;
      current: boolean;
    }[];
    expect(list).toHaveLength(2);
    const phoneSession = list.find((s) => !s.current)!;

    expect((await other.post(`/api/v1/auth/sessions/${phoneSession.id}/revoke`)).status).toBe(404);
    expect((await laptop.post(`/api/v1/auth/sessions/${phoneSession.id}/revoke`)).status).toBe(200);
    expect((await phone.get("/api/v1/auth/me")).status).toBe(401);
    expect((await laptop.get("/api/v1/auth/me")).status).toBe(200);
  });

  it("changes the password and signs out the other devices", async () => {
    const email = ctx.companyA.users.USER.email;
    const other = await signedIn(ctx, email);
    const client = await signedIn(ctx, email);

    const wrong = await client.post("/api/v1/auth/password", {
      currentPassword: "nope",
      newPassword: "N3w-passphrase",
    });
    expect(wrong.status).toBe(422);
    expect(wrong.body).toMatchObject({
      error: { details: { fields: [{ path: "currentPassword" }] } },
    });

    const same = await client.post("/api/v1/auth/password", {
      currentPassword: PASSWORD,
      newPassword: PASSWORD,
    });
    expect(same.status).toBe(422);

    const ok = await client.post("/api/v1/auth/password", {
      currentPassword: PASSWORD,
      newPassword: "N3w-passphrase",
    });
    expect(ok.status).toBe(200);
    expect((await client.get("/api/v1/auth/me")).status).toBe(200);
    expect((await other.get("/api/v1/auth/me")).status).toBe(401);
    expect((await new Client(ctx.app).login(email)).status).toBe(401);
    expect((await new Client(ctx.app).login(email, "N3w-passphrase")).status).toBe(200);
  });
});

describe("request hardening", () => {
  it("refuses cross-site writes", async () => {
    const client = await signedIn(ctx, ctx.companyA.users.USER.email);
    const evil = await client.post("/api/v1/auth/logout", undefined, {
      origin: "https://evil.example",
    });
    expect(evil.status).toBe(403);
    const crossSite = await client.post("/api/v1/auth/logout", undefined, {
      "sec-fetch-site": "cross-site",
    });
    expect(crossSite.status).toBe(403);
    expect((await client.get("/api/v1/auth/me")).status).toBe(200); // still signed in
  });

  it("marks API responses as not cacheable and sets security headers", async () => {
    const res = await new Client(ctx.app).get("/api/v1/auth/me");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  });

  it("answers unknown endpoints with the error envelope", async () => {
    const res = await new Client(ctx.app).get("/api/v1/nope");
    expect(res).toMatchObject({ status: 404, body: { error: { code: "NOT_FOUND" } } });
  });

  it("serves /health without a session", async () => {
    expect((await new Client(ctx.app).get("/health")).body).toEqual({ data: { status: "ok" } });
  });
});
