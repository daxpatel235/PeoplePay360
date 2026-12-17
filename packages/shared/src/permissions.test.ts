/**
 * The role invariants of the old app (OLD_APP_MAP section 2), kept as tests.
 * People and money writes never overlap, only HR approves leave, admin-only stays admin-only.
 */
import { describe, expect, it } from "vitest";
import { ROLE_NAMES } from "./enums.js";
import {
  ADMIN_ONLY,
  MONEY_WRITES,
  PEOPLE_WRITES,
  PERMISSIONS,
  permissionsFor,
  ROLE_PERMISSIONS,
  SELF_SERVICE,
  SHARED_READ,
} from "./permissions.js";

const READ_ONLY = /:(read)$/;

describe("permission matrix", () => {
  it("uses one naming style and has no duplicates", () => {
    for (const p of PERMISSIONS) expect(p).toMatch(/^[a-z_]+(:[a-z_]+){1,2}$/);
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
  });

  it("puts every permission in exactly one group", () => {
    const groups = [SELF_SERVICE, SHARED_READ, PEOPLE_WRITES, MONEY_WRITES, ADMIN_ONLY].flat();
    expect([...groups].sort()).toEqual([...PERMISSIONS].sort());
  });

  it("keeps people writes and money writes apart", () => {
    const money = new Set(MONEY_WRITES);
    expect(PEOPLE_WRITES.filter((p) => money.has(p))).toEqual([]);
    for (const p of PEOPLE_WRITES) expect(ROLE_PERMISSIONS.HR_PAYROLL_MANAGER.has(p)).toBe(false);
    for (const p of MONEY_WRITES) expect(ROLE_PERMISSIONS.HR_MANAGER.has(p)).toBe(false);
  });

  it("shares only reads between the two managers", () => {
    for (const p of SHARED_READ) expect(p).toMatch(READ_ONLY);
  });

  it("lets only HR managers (and Admin) approve time off", () => {
    expect(ROLE_PERMISSIONS.HR_MANAGER.has("timeoff:approve")).toBe(true);
    expect(ROLE_PERMISSIONS.ADMIN.has("timeoff:approve")).toBe(true);
    expect(ROLE_PERMISSIONS.HR_PAYROLL_MANAGER.has("timeoff:approve")).toBe(false);
  });

  it("gives administration to Admin alone", () => {
    for (const role of ROLE_NAMES) {
      if (role === "ADMIN") continue;
      for (const p of ADMIN_ONLY) expect(ROLE_PERMISSIONS[role].has(p)).toBe(false);
    }
    expect(ROLE_PERMISSIONS.ADMIN.size).toBe(PERMISSIONS.length);
  });

  it("gives plain users self-service only", () => {
    expect([...ROLE_PERMISSIONS.USER].sort()).toEqual([...SELF_SERVICE].sort());
    expect([...ROLE_PERMISSIONS.HR_PAYROLL_USER].sort()).toEqual([...SELF_SERVICE].sort());
  });

  it("lets the payroll manager read contracts and schedules (fixed in the port)", () => {
    expect(ROLE_PERMISSIONS.HR_PAYROLL_MANAGER.has("contract:read")).toBe(true);
    expect(ROLE_PERMISSIONS.HR_PAYROLL_MANAGER.has("schedule:read")).toBe(true);
  });

  it("combines roles and always includes self-service", () => {
    expect(permissionsFor([]).has("own:payslip:read")).toBe(true);
    const both = permissionsFor(["HR_MANAGER", "HR_PAYROLL_MANAGER"]);
    expect(both.has("timeoff:approve") && both.has("payrun:pay")).toBe(true);
    expect(both.has("audit:read")).toBe(false);
  });
});
