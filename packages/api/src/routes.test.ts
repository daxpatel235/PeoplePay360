/**
 * Every API route, with who may call it. A new route fails the coverage test until it is listed
 * here, and each listed route is called as every role: no session → 401, missing permission → 403.
 */
import { ROLE_NAMES, ROLE_PERMISSIONS, type Permission } from "@peoplepay360/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, setupApi, signedIn, type TestContext } from "./test-helpers.js";

type Access = "public" | "signed-in" | Permission;

/** `METHOD /path` (with `:params` as Hono registers them) → who may call it. */
export const ROUTE_ACCESS: Record<string, Access> = {
  "POST /api/v1/auth/login": "public",
  "POST /api/v1/auth/logout": "signed-in",
  "GET /api/v1/auth/me": "signed-in",
  "GET /api/v1/auth/sessions": "signed-in",
  "POST /api/v1/auth/sessions/:id/revoke": "signed-in",
  "POST /api/v1/auth/password": "signed-in",
  "GET /api/v1/audit-logs": "audit:read",

  "GET /api/v1/organization/profile": "signed-in",
  "PATCH /api/v1/organization/profile": "organization:manage",
  "GET /api/v1/organization/departments": "organization:read",
  "POST /api/v1/organization/departments": "organization:manage",
  "GET /api/v1/organization/departments/:id": "organization:read",
  "PATCH /api/v1/organization/departments/:id": "organization:manage",
  "POST /api/v1/organization/departments/:id/active": "organization:manage",
  "GET /api/v1/organization/designations": "organization:read",
  "POST /api/v1/organization/designations": "organization:manage",
  "GET /api/v1/organization/designations/:id": "organization:read",
  "PATCH /api/v1/organization/designations/:id": "organization:manage",
  "POST /api/v1/organization/designations/:id/active": "organization:manage",
  "GET /api/v1/organization/locations": "organization:read",
  "POST /api/v1/organization/locations": "organization:manage",
  "GET /api/v1/organization/locations/:id": "organization:read",
  "PATCH /api/v1/organization/locations/:id": "organization:manage",
  "POST /api/v1/organization/locations/:id/active": "organization:manage",

  "GET /api/v1/employees": "employee:read",
  "POST /api/v1/employees": "employee:create",
  "GET /api/v1/employees/:id": "employee:read",
  "PATCH /api/v1/employees/:id": "employee:update",
  "POST /api/v1/employees/:id/archive": "employee:delete",
  "POST /api/v1/employees/:id/restore": "employee:update",
  "POST /api/v1/employees/:id/terminate": "employee:update",
  "POST /api/v1/employees/:id/reactivate": "employee:update",
  "POST /api/v1/employees/:id/status": "employee:update",
  "GET /api/v1/employees/:id/overview": "employee:read",
  "GET /api/v1/employees/:id/payroll-history": "payslip:read",

  "GET /api/v1/documents": "employee:read",
  "POST /api/v1/documents": "employee:update",
  "POST /api/v1/documents/upload": "employee:update",
  "GET /api/v1/documents/:id": "employee:read",
  "GET /api/v1/documents/:id/file": "employee:read",
  "POST /api/v1/documents/:id/status": "employee:update",
};

const SAMPLE_ID = "00000000-0000-4000-8000-000000000000";
const concrete = (path: string) => path.replace(/:[A-Za-z]+/g, SAMPLE_ID);

let ctx: TestContext;
const clients = new Map<string, Client>();

beforeAll(async () => {
  ctx = await setupApi();
  for (const role of ROLE_NAMES)
    clients.set(role, await signedIn(ctx, ctx.companyA.users[role].email));
});
afterAll(() => ctx.cleanup());

describe("route access", () => {
  it("lists every registered API route", () => {
    const registered = ctx.app.routes
      .filter((r) => r.method !== "ALL" && r.path.startsWith("/api/"))
      .map((r) => `${r.method} ${r.path}`);
    expect([...new Set(registered)].sort()).toEqual(Object.keys(ROUTE_ACCESS).sort());
  });

  const protectedRoutes = Object.entries(ROUTE_ACCESS).filter(([, access]) => access !== "public");

  it.each(protectedRoutes)("%s refuses anonymous callers", async (route) => {
    const [method, path] = route.split(" ") as [string, string];
    const res = await new Client(ctx.app).request(
      method,
      concrete(path),
      method === "GET" ? undefined : {},
    );
    expect(res.status).toBe(401);
  });

  it.each(protectedRoutes.filter(([, a]) => a !== "signed-in"))(
    "%s enforces %s for every role",
    async (route, access) => {
      const [method, path] = route.split(" ") as [string, string];
      for (const role of ROLE_NAMES) {
        const res = await clients
          .get(role)!
          .request(method, concrete(path), method === "GET" ? undefined : {});
        const allowed = ROLE_PERMISSIONS[role].has(access as Permission);
        if (allowed)
          expect([401, 403], `${role} should pass the permission check`).not.toContain(res.status);
        else expect(res.status, `${role} must be refused`).toBe(403);
      }
    },
  );
});
