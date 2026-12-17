/**
 * Test fixtures: a migrated database with two companies, one user per role in each, a fake clock,
 * and a tiny cookie-keeping client around `app.request`.
 */
import { schema, type Db } from "@peoplepay360/db";
import { migratedDatabase } from "@peoplepay360/db/test-helpers";
import { ROLE_NAMES, type RoleName } from "@peoplepay360/shared";
import { hashPassword } from "./auth/password.js";
import { createApp, type App } from "./app.js";
import type { ApiConfig, Clock, Logger } from "./context.js";

export const PASSWORD = "Password123!";
export const ORIGIN = "http://localhost";

export class FakeClock implements Clock {
  constructor(private ms = Date.parse("2026-12-16T09:00:00Z")) {}
  now(): Date {
    return new Date(this.ms);
  }
  advance(ms: number): void {
    this.ms += ms;
  }
}

export interface Company {
  id: string;
  name: string;
  /** One user per role: `users.ADMIN.email` etc. */
  users: Record<RoleName, { id: string; email: string }>;
}

let passwordHash: Promise<string> | null = null;

function seedCompany(db: Db, slug: string, name: string, hash: string): Company {
  const org = db.insert(schema.organizations).values({ name, slug }).returning().get();
  const users = {} as Company["users"];
  for (const role of ROLE_NAMES) {
    const email = `${role.toLowerCase().replaceAll("_", ".")}@${slug}.test`;
    const user = db
      .insert(schema.users)
      .values({ organizationId: org.id, email, passwordHash: hash, fullName: `${name} ${role}` })
      .returning()
      .get();
    db.insert(schema.userRoles).values({ userId: user.id, role }).run();
    users[role] = { id: user.id, email };
  }
  return { id: org.id, name, users };
}

export interface TestContext {
  app: App;
  db: Db;
  clock: FakeClock;
  companyA: Company;
  companyB: Company;
  errors: string[];
  cleanup(): void;
}

export async function setupApi(config: Partial<ApiConfig> = {}): Promise<TestContext> {
  const database = migratedDatabase();
  passwordHash ??= hashPassword(PASSWORD);
  const hash = await passwordHash;
  const companyA = seedCompany(database.db, "alpha", "Alpha Traders", hash);
  const companyB = seedCompany(database.db, "beta", "Beta Exports", hash);
  const clock = new FakeClock();
  const errors: string[] = [];
  const logger: Logger = { info: () => {}, error: (message) => errors.push(message) };
  const app = createApp({ db: database.db, clock, config, logger });
  return { app, db: database.db, clock, companyA, companyB, errors, cleanup: database.cleanup };
}

/** A browser-like client: keeps the session cookie and sends a same-origin `Origin` on writes. */
export class Client {
  cookie: string | null = null;

  constructor(private readonly app: App) {}

  async request(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) {
    const init: RequestInit = { method, headers: { ...headers } };
    const h = init.headers as Record<string, string>;
    if (this.cookie) h.cookie = this.cookie;
    if (method !== "GET" && !("origin" in h)) h.origin = ORIGIN;
    if (body !== undefined) {
      h["content-type"] = "application/json";
      init.body = typeof body === "string" ? body : JSON.stringify(body);
    }
    const res = await this.app.request(`${ORIGIN}${path}`, init);
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";")[0]!;
      this.cookie = pair.endsWith("=") ? null : pair;
    }
    const text = await res.text();
    return {
      status: res.status,
      headers: res.headers,
      body: text ? (JSON.parse(text) as Record<string, unknown>) : null,
    };
  }

  get = (path: string) => this.request("GET", path);
  post = (path: string, body?: unknown, headers?: Record<string, string>) =>
    this.request("POST", path, body, headers);
  patch = (path: string, body?: unknown) => this.request("PATCH", path, body);

  async login(email: string, password = PASSWORD) {
    return this.post("/api/v1/auth/login", { email, password });
  }
}

// ---------------------------------------------------------------------------------------------
// Direct-to-database fixtures for module tests (bypass the API; the API is what's under test).
// ---------------------------------------------------------------------------------------------

let fixtureCounter = 0;

export function seedDepartment(db: Db, organizationId: string, name = "Engineering") {
  return db
    .insert(schema.departments)
    .values({ organizationId, name, code: name.slice(0, 3).toUpperCase() + ++fixtureCounter })
    .returning()
    .get();
}

export function seedEmployee(
  db: Db,
  organizationId: string,
  values: Partial<typeof schema.employees.$inferInsert> = {},
) {
  const n = ++fixtureCounter;
  return db
    .insert(schema.employees)
    .values({
      organizationId,
      employeeCode: `T-${n}`,
      firstName: "Test",
      lastName: `Person ${n}`,
      email: `person${n}@example.test`,
      hireDate: "2025-01-01",
      department: "Engineering",
      jobPosition: "Developer",
      ...values,
    })
    .returning()
    .get();
}

export function seedContract(
  db: Db,
  organizationId: string,
  employeeId: string,
  values: Partial<typeof schema.contracts.$inferInsert> = {},
) {
  return db
    .insert(schema.contracts)
    .values({
      organizationId,
      employeeId,
      contractNumber: `C-${++fixtureCounter}`,
      startDate: "2025-01-01",
      wagePaise: 5_000_000,
      status: "ACTIVE",
      ...values,
    })
    .returning()
    .get();
}

export async function signedIn(ctx: TestContext, email: string): Promise<Client> {
  const client = new Client(ctx.app);
  const res = await client.login(email);
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${JSON.stringify(res.body)}`);
  return client;
}
