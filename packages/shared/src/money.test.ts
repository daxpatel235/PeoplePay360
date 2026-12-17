/**
 * Tests for the paise money helpers (68 cases).
 * Parsing, half-up rounding like Python's `ROUND_HALF_UP`, Indian grouping, proration and overflow.
 */
import { describe, expect, it } from "vitest";
import {
  addPaise,
  divRoundHalfUp,
  formatINR,
  milliPercent,
  MoneyError,
  paise,
  parsePercent,
  parseRupees,
  percentOf,
  prorate,
  rupeesToPaise,
  subtractPaise,
  toPercentString,
  toRupeeString,
} from "./index.js";

describe("paise()", () => {
  it("accepts whole safe integers", () => {
    expect(paise(0)).toBe(0);
    expect(paise(-150)).toBe(-150);
  });

  it.each([0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    "rejects %s",
    (value) => {
      expect(() => paise(value)).toThrow(MoneyError);
    },
  );
});

describe("divRoundHalfUp (Python ROUND_HALF_UP: ties away from zero)", () => {
  it.each([
    [5n, 2n, 3n],
    [-5n, 2n, -3n],
    [5n, -2n, -3n],
    [-5n, -2n, 3n],
    [7n, 3n, 2n],
    [8n, 3n, 3n],
    [-7n, 3n, -2n],
    [-8n, 3n, -3n],
    [0n, 9n, 0n],
    [6n, 3n, 2n],
  ])("%s / %s = %s", (n, d, expected) => {
    expect(divRoundHalfUp(n, d)).toBe(expected);
  });

  it("throws on division by zero", () => {
    expect(() => divRoundHalfUp(1n, 0n)).toThrow(MoneyError);
  });
});

describe("parseRupees", () => {
  it.each([
    ["0", 0],
    ["1", 100],
    ["1.5", 150],
    ["1.05", 105],
    ["0.01", 1],
    ["-0.05", -5],
    ["+12", 1200],
    ["  1234.56 ", 123456],
    ["30000.00", 3_000_000],
    ["007.10", 710],
  ])("%j → %d paise", (text, expected) => {
    expect(parseRupees(text)).toBe(expected);
  });

  it.each(["", "abc", "1,234.00", "₹10", "1.", ".5", "1.2.3", "1e3", "--1", "0x10"])(
    "rejects %j",
    (text) => {
      expect(() => parseRupees(text)).toThrow(MoneyError);
    },
  );

  it("rejects more than 2 decimal places instead of silently rounding", () => {
    expect(() => parseRupees("1.005")).toThrow(/at most 2 decimal places/);
  });

  it("rejects amounts beyond the safe integer range", () => {
    expect(() => parseRupees("90071992547409.92")).toThrow(/too large/);
  });
});

describe("toRupeeString", () => {
  it.each([
    [0, "0.00"],
    [5, "0.05"],
    [-5, "-0.05"],
    [100, "1.00"],
    [123456, "1234.56"],
    [-123456, "-1234.56"],
  ])("%d → %j", (value, expected) => {
    expect(toRupeeString(paise(value))).toBe(expected);
  });

  it("round-trips with parseRupees", () => {
    for (const value of [0, 1, -1, 99, 100, 101, 123456789, -987654321]) {
      expect(parseRupees(toRupeeString(paise(value)))).toBe(value);
    }
  });
});

describe("formatINR (Indian digit grouping)", () => {
  it.each([
    [0, "₹0.00"],
    [5, "₹0.05"],
    [99_999, "₹999.99"],
    [100_000, "₹1,000.00"],
    [12_345_678, "₹1,23,456.78"],
    [1_234_567_890, "₹1,23,45,678.90"],
    [-12_345_678, "-₹1,23,456.78"],
  ])("%d → %j", (value, expected) => {
    expect(formatINR(paise(value))).toBe(expected);
  });

  it("can omit the rupee symbol", () => {
    expect(formatINR(paise(10_000_000), { symbol: false })).toBe("1,00,000.00");
  });
});

describe("addPaise / subtractPaise", () => {
  it("adds and subtracts exactly", () => {
    expect(addPaise(paise(10), paise(20), paise(-5))).toBe(25);
    expect(addPaise()).toBe(0);
    expect(subtractPaise(paise(10), paise(25))).toBe(-15);
  });

  it("throws instead of losing precision", () => {
    expect(() => addPaise(paise(Number.MAX_SAFE_INTEGER), paise(1))).toThrow(/too large/);
  });
});

describe("percentOf", () => {
  it("12% of ₹30,000.00 = ₹3,600.00 (old engine explanation example)", () => {
    expect(percentOf(parseRupees("30000.00"), parsePercent("12"))).toBe(parseRupees("3600.00"));
  });

  it("rounds ties half-up once, at the end", () => {
    // 12.5% of ₹0.04 = 0.5 paise → 1 paisa
    expect(percentOf(paise(4), parsePercent("12.5"))).toBe(1);
    // 12.5% of −₹0.04 = −0.5 paise → −1 paisa (away from zero)
    expect(percentOf(paise(-4), parsePercent("12.5"))).toBe(-1);
    // 3.333% of ₹1,000.01 = 3333.03333 paise → 3333 paise
    expect(percentOf(paise(100_001), parsePercent("3.333"))).toBe(3333);
  });

  it("does not overflow on large amounts (BigInt inside)", () => {
    const tenCrore = parseRupees("100000000.00");
    expect(percentOf(tenCrore, parsePercent("99.999"))).toBe(parseRupees("99999000.00"));
  });
});

describe("prorate", () => {
  it("prorates a monthly wage by worked/working days", () => {
    // ₹25,000 × 17 / 22 = ₹19,318.1818… → ₹19,318.18
    expect(prorate(parseRupees("25000"), 17, 22)).toBe(parseRupees("19318.18"));
  });

  it("supports half days by scaling the ratio", () => {
    // ₹22,000 × 10.5 / 22 = ₹10,500.00
    expect(prorate(parseRupees("22000"), 21, 44)).toBe(parseRupees("10500.00"));
  });

  it("throws on a zero denominator", () => {
    expect(() => prorate(paise(100), 1, 0)).toThrow(MoneyError);
  });
});

describe("percentages", () => {
  it.each([
    ["12", 12_000, "12.000"],
    ["12.5", 12_500, "12.500"],
    ["0.001", 1, "0.001"],
    ["100", 100_000, "100.000"],
    ["-1.25", -1_250, "-1.250"],
  ])("%j ↔ %d ↔ %j", (text, value, formatted) => {
    expect(parsePercent(text)).toBe(value);
    expect(toPercentString(milliPercent(value))).toBe(formatted);
  });

  it("rejects more than 3 decimal places", () => {
    expect(() => parsePercent("1.2345")).toThrow(MoneyError);
  });
});

describe("rupeesToPaise", () => {
  it("converts whole rupees", () => {
    expect(rupeesToPaise(30_000)).toBe(3_000_000);
    expect(() => rupeesToPaise(1.5)).toThrow(MoneyError);
  });
});
