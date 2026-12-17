/**
 * Tests for the typed client (`hc<ApiRoutes>`) that the UI will use.
 * Proves responses and bodies are typed, so a route change breaks the compile, not the users.
 */
import { hc } from "hono/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiRoutes } from "./app.js";
import { ORIGIN, PASSWORD, setupApi, type TestContext } from "./test-helpers.js";

let ctx: TestContext;
beforeEach(async () => {
  ctx = await setupApi();
});
afterEach(() => ctx.cleanup());

describe("typed client", () => {
  it("signs in and reads /me with full types", async () => {
    let cookie = "";
    const client = hc<ApiRoutes>(`${ORIGIN}/api/v1`, {
      fetch: async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        headers.set("origin", ORIGIN);
        if (cookie) headers.set("cookie", cookie);
        const res = await ctx.app.request(input instanceof Request ? input : String(input), {
          ...init,
          headers,
        });
        const set = res.headers.get("set-cookie");
        if (set) cookie = set.split(";")[0]!;
        return res;
      },
    });

    const login = await client.auth.login.$post({
      json: { email: ctx.companyA.users.ADMIN.email, password: PASSWORD },
    });
    expect(login.status).toBe(200);

    const res = await client.auth.me.$get();
    if (res.status !== 200) throw new Error(`unexpected ${res.status}`);
    const { data } = await res.json();
    // These property accesses are type-checked against the route's response.
    expect(data.organization.name).toBe("Alpha Traders");
    expect(data.roles).toEqual(["ADMIN"]);
    expect(data.permissions).toContain("audit:read");
    // @ts-expect-error: proves the response is typed, not `any`.
    expect(data.notAField).toBeUndefined();

    // @ts-expect-error: the body is typed from the shared login schema.
    void client.auth.login.$post({ json: { email: "a@b.co" } });
  });
});
