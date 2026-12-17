/**
 * Tests for the formula language.
 * Exact arithmetic, Python precedence and rounding, safety refusals and syntax errors.
 */
import { describe, expect, it } from "vitest";
import { dec, type Dec } from "../decimal.js";
import { FormulaError } from "../errors.js";
import { evaluateFormula, formulaVariables, parseFormula, validateFormula } from "./index.js";

const vars = new Map<string, Dec>([
  ["basic", dec("30000")],
  ["gross", dec("50000")],
  ["zero", dec(0)],
  ["worked_days", dec("19.5")],
  ["working_days", dec("22")],
]);
const ev = (formula: string): string => evaluateFormula(formula, vars).toString();
const fails = (formula: string, message?: RegExp | string) => {
  const run = () => evaluateFormula(formula, vars);
  expect(run).toThrow(FormulaError);
  if (message) expect(run).toThrow(message);
};

describe("formula evaluation", () => {
  it("does payroll arithmetic exactly", () => {
    expect(ev("basic * 0.12")).toBe("3600");
    expect(ev("min(basic * 0.12, 1800)")).toBe("1800");
    expect(ev("max((gross - 75000) * 0.10, 0)")).toBe("0");
    expect(ev("0.1 + 0.2")).toBe("0.3"); // no binary floating point
    expect(ev("basic * (worked_days / working_days)")).toBe("26590.90909090909090909090909");
  });

  it("follows Python precedence and associativity", () => {
    expect(ev("2 + 3 * 4")).toBe("14");
    expect(ev("-2 ** 2")).toBe("-4");
    expect(ev("2 ** 3 ** 2")).toBe("512");
    expect(ev("2 ** -1")).toBe("0.5");
    expect(ev("10 - 3 - 2")).toBe("5");
    expect(ev("not 1 == 2")).toBe("1");
    expect(ev("1 if 0 else 2 if 0 else 3")).toBe("3");
    expect(ev("1 + 2 if 0 else 10")).toBe("10");
  });

  it("uses Python decimal semantics for // and %", () => {
    expect(ev("7 // 2")).toBe("3");
    expect(ev("-7 // 2")).toBe("-3"); // truncates toward zero, unlike Python ints
    expect(ev("-7 % 3")).toBe("-1"); // sign of the dividend
    expect(ev("7 % -3")).toBe("1");
  });

  it("rounds half-up in round(), including negative places", () => {
    expect(ev("round(2.675, 2)")).toBe("2.68");
    expect(ev("round(2.5)")).toBe("3");
    expect(ev("round(-2.5)")).toBe("-3");
    expect(ev("round(1250, -2)")).toBe("1300");
    expect(ev("round(basic, 2.9)")).toBe("30000"); // digits are truncated like Python int()
    fails("round(basic, 7)", "round() supports between -6 and 6 decimal places.");
  });

  it("treats booleans as 1/0 and chains comparisons", () => {
    expect(ev("True + True")).toBe("2");
    expect(ev("1 < 2 < 3")).toBe("1");
    expect(ev("3 > 2 > 2")).toBe("0");
    expect(ev("basic and 0")).toBe("0");
    expect(ev("0 or gross")).toBe("1");
  });

  it("short-circuits and/or (the old evaluator did not)", () => {
    expect(ev("zero != 0 and 100 / zero > 1")).toBe("0");
    expect(ev("zero == 0 or 100 / zero > 1")).toBe("1");
  });

  it("reports runtime errors cleanly", () => {
    fails("basic / zero", "Division by zero in formula.");
    fails("0 / 0", "Arithmetic error in formula.");
    fails("2 ** 101", "Exponents larger than 100");
    fails("(10 ** 100) ** 100 ** 100", "Exponents larger than 100");
    fails("((10 ** 100) ** 100) ** 100", "Arithmetic error in formula."); // overflow
    fails("bonus + 1", "Unknown variable 'bonus' in formula.");
  });

  it("lists the available variables when one is unknown", () => {
    try {
      evaluateFormula("bonus", vars);
    } catch (error) {
      expect((error as FormulaError).details).toEqual({
        available: ["basic", "gross", "worked_days", "working_days", "zero"],
      });
    }
  });

  it("lets Infinity flow like Python's decimal, but refuses undefined results", () => {
    expect(ev("0 ** -1")).toBe("Infinity");
    expect(ev("1 / (0 ** -1)")).toBe("0");
    fails("(0 ** -1) - (0 ** -1)", "Arithmetic error");
    fails("round(0 ** -1)", "Error calling 'round'");
  });
});

describe("formula safety and syntax", () => {
  it.each([
    ["__import__('os')", /numeric literals|not allowed/],
    ["basic.real", "Attribute"],
    ["basic[0]", "Square brackets"],
    ["[1]", "Square brackets"],
    ["{1: 2}", "Curly brackets"],
    ["lambda: 1", "'lambda' is not allowed"],
    ["1 in 2", "'in' is not allowed"],
    ["1 is 1", "'is' is not allowed"],
    ["~1", "Invert"],
    ["1 & 2", "BitAnd"],
    ["1 << 2", "LShift"],
    ["'text'", "Only numeric literals"],
    ["f'{basic}'", "Only numeric literals"],
    ["None", "Only numeric literals"],
    ["1j", "Only numeric literals"],
    ["eval(1)", "Function 'eval' is not allowed"],
    ["constructor(1)", "Function 'constructor' is not allowed"],
    ["min(a=1)", "Keyword arguments"],
    ["min(*basic)", "Starred"],
    ["(1)(2)", "Only simple function calls"],
    ["min(1, 2)(3)", "Only simple function calls"],
    ["1, 2", "Tuple"],
    ["()", "Tuple"],
    ["1 = 2", "syntax error"],
    ["basic +", "syntax error"],
    ["(basic", "syntax error"],
    ["basic)", "syntax error"],
    ["1 if 2", "syntax error"],
    ["01", "leading zeros"],
    ["12abc", "syntax error"],
    ["", "Formula is empty."],
    ["   ", "Formula is empty."],
    ["max()", "Error calling 'max'"],
    ["abs(1, 2)", "Error calling 'abs'"],
    ["round(1, 2, 3)", "Error calling 'round'"],
  ])("refuses %s", (formula, message) => {
    expect(() => validateFormula(formula)).toThrow(FormulaError);
    expect(() => validateFormula(formula)).toThrow(message);
  });

  it("refuses formulas longer than 500 characters and absurd nesting", () => {
    expect(() => validateFormula("1+".repeat(250) + "1")).toThrow("maximum length of 500");
    expect(() => validateFormula("(".repeat(150) + "1" + ")".repeat(150))).toThrow(
      "nested too deeply",
    );
  });

  it("accepts Python number spellings", () => {
    expect(ev("0x10 + 0o10 + 0b10")).toBe("26");
    expect(ev("1_000 * 2")).toBe("2000");
    expect(ev("1. + .5 + 1e3 + 1E-2")).toBe("1001.51");
    expect(ev("1if 1 else 2")).toBe("1");
  });

  it("accepts whitespace and line breaks anywhere (the old app refused a leading space)", () => {
    expect(ev(" basic")).toBe("30000");
    expect(ev("basic +\n 1")).toBe("30001");
  });

  it("validates structure at save time without needing values", () => {
    expect(() => validateFormula("monthly_wage * (worked_days / working_days)")).not.toThrow();
    expect(() => validateFormula("foo(1)")).toThrow("Function 'foo' is not allowed"); // old app: only at payrun time
    expect(parseFormula("basic").type).toBe("name");
  });

  it("lists the variables a formula uses", () => {
    expect(formulaVariables("min(basic * 0.12, cap) if gross > 0 else hra")).toEqual([
      "basic",
      "cap",
      "gross",
      "hra",
    ]);
  });
});
