/**
 * Tests for response formatting.
 * Stored integers come back as exact decimal text; null stays null.
 */
import { describe, expect, it } from "vitest";
import { money, percent, quantity, timestamp } from "./format.js";

describe("response formatting", () => {
  it("turns stored integers back into exact decimal text", () => {
    expect(money(123456)).toBe("1234.56");
    expect(money(-5)).toBe("-0.05");
    expect(money(null)).toBeNull();
    expect(percent(12_500)).toBe("12.500");
    expect(quantity(750)).toBe("7.50");
    expect(timestamp(new Date("2026-12-16T09:00:00Z"))).toBe("2026-12-16T09:00:00.000Z");
    expect(timestamp(null)).toBeNull();
  });

  it("refuses non-integers instead of rounding silently", () => {
    expect(() => money(1.5)).toThrow();
  });
});
