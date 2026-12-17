/**
 * Tests for the audit log.
 * Secret scrubbing, masking, change diffs, and the Admin-only, company-scoped audit API.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { audit, changes, scrub } from "./audit.js";
import { setupApi, signedIn, type TestContext } from "./test-helpers.js";

describe("audit scrubbing", () => {
  it("hides secrets and masks bank/PAN identifiers, also when nested", () => {
    expect(
      scrub({
        password: "hunter2",
        newPassword: "x",
        passwordHash: "$argon2id$…",
        apiKey: "k",
        bankAccountNumber: "123456789012",
        taxIdentifier: "ABCDE1234F",
        bankIdentifier: "HDFC0001245",
        nested: { sessionToken: "t", name: "Asha" },
        when: new Date("2026-12-16T00:00:00Z"),
        list: [{ secret: "s" }],
      }),
    ).toEqual({
      password: "***",
      newPassword: "***",
      passwordHash: "***",
      apiKey: "***",
      bankAccountNumber: "********9012",
      taxIdentifier: "******234F",
      bankIdentifier: "*******1245",
      nested: { sessionToken: "***", name: "Asha" },
      when: "2026-12-16T00:00:00.000Z",
      list: [{ secret: "***" }],
    });
    expect(scrub({})).toBeNull();
  });

  it("keeps only changed fields", () => {
    expect(changes({ a: 1, b: "x", c: null }, { a: 1, b: "y", c: undefined })).toEqual({
      oldValues: { b: "x" },
      newValues: { b: "y" },
    });
    expect(changes({ a: 1 }, { a: 1 })).toBeNull();
  });
});

describe("audit log API", () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await setupApi();
  });
  afterEach(() => ctx.cleanup());

  it("shows an Admin their own company's entries only, newest first", async () => {
    const adminA = await signedIn(ctx, ctx.companyA.users.ADMIN.email);
    await signedIn(ctx, ctx.companyB.users.ADMIN.email);
    audit(
      ctx.db,
      {
        organizationId: ctx.companyA.id,
        userId: ctx.companyA.users.HR_MANAGER.id,
        actorName: "HR",
        ipAddress: null,
      },
      {
        action: "employee.update",
        entityType: "Employee",
        entityId: "e1",
        newValues: { bankAccountNumber: "123456789012" },
      },
      new Date(ctx.clock.now().getTime() + 1000),
    );

    const res = await adminA.get("/api/v1/audit-logs?pageSize=10");
    expect(res.status).toBe(200);
    const data = res.body!.data as {
      items: { action: string; newValues: unknown }[];
      total: number;
    };
    expect(data.total).toBe(2); // A's login + the update; B's login is invisible
    expect(data.items[0]).toMatchObject({
      action: "employee.update",
      newValues: { bankAccountNumber: "********9012" },
    });
    expect(data.items[1]!.action).toBe("auth.login");

    const filtered = await adminA.get("/api/v1/audit-logs?action=auth.login");
    expect((filtered.body!.data as { total: number }).total).toBe(1);
  });

  it("validates the query string", async () => {
    const admin = await signedIn(ctx, ctx.companyA.users.ADMIN.email);
    expect((await admin.get("/api/v1/audit-logs?pageSize=5000")).status).toBe(422);
    expect((await admin.get("/api/v1/audit-logs?page=0")).status).toBe(422);
  });
});
