/**
 * Evaluates a parsed formula with exact decimals, matching the old Python evaluator value for value.
 * Booleans are 1/0, `and`/`or` short-circuit, and Infinity follows Python's rules.
 *
 * Mirrors the old `engines/formula.py`.
 *
 * Differences from the old app, all of which only turn an old error into a result:
 * - `and` / `or` short-circuit, so `x != 0 and 100 / x > 1` works when x is 0. The old evaluator
 *   evaluated every operand first and failed with "Division by zero".
 */
import DecimalJs from "decimal.js";
import { FormulaError } from "../errors.js";
import { absolute, negate, ONE, PyDecimal, ZERO, type Dec } from "../decimal.js";
import type { BinaryOp, CompareOp, FormulaNode } from "./parser.js";

/** Exponents beyond ±100 are refused (old app: unbounded ones overflowed into a 500 error). */
export const MAX_EXPONENT = 100;
const MAX_EXPONENT_DEC = new PyDecimal(MAX_EXPONENT);
/** Python's quantize/`//`/`%` refuse results with more digits than the 28-digit precision. */
const PRECISION_LIMIT = new PyDecimal("1e28");
/** For exact power-of-ten shifts in `round(x, -n)`; formulas are at most 500 characters. */
const Exact = DecimalJs.clone({ precision: 1_000, rounding: DecimalJs.ROUND_HALF_UP });

export type Variables = ReadonlyMap<string, Dec>;

function arithmeticError(): FormulaError {
  return new FormulaError("Arithmetic error in formula.");
}

function divisionByZero(): FormulaError {
  return new FormulaError("Division by zero in formula.");
}

/**
 * Infinity follows Python's decimal rules, because the old engine let it flow through a formula:
 * `0 ** -1` is Infinity and `1 / (0 ** -1)` is 0. Undefined results (∞ − ∞, ∞ × 0, ∞ % x) and
 * overflow of finite operands are errors. An infinite *line amount* is refused by the engine.
 */
function checked(result: Dec, ...operands: Dec[]): Dec {
  if (result.isNaN()) throw arithmeticError();
  if (!result.isFinite() && operands.every((o) => o.isFinite())) throw arithmeticError(); // overflow
  return result;
}

function power(base: Dec, exponent: Dec): Dec {
  if (exponent.abs().gt(MAX_EXPONENT_DEC)) {
    throw new FormulaError(`Exponents larger than ${MAX_EXPONENT} are not allowed in formulas.`);
  }
  if (base.isZero()) {
    if (exponent.isZero()) throw arithmeticError(); // Python: 0 ** 0 is InvalidOperation
    return exponent.isNegative() ? new PyDecimal(Infinity) : ZERO; // Python: 0 ** -n is Infinity
  }
  if (base.isNegative() && !exponent.isInteger()) throw arithmeticError();
  return checked(base.pow(exponent), base, exponent);
}

/** `x / 0` (also `//`): Infinity stays infinite; 0 / 0 is undefined; anything else is division by zero. */
function divideByZero(a: Dec): Dec {
  if (!a.isFinite()) return new PyDecimal(a.isNegative() ? -Infinity : Infinity);
  throw a.isZero() ? arithmeticError() : divisionByZero();
}

function binary(op: BinaryOp, a: Dec, b: Dec): Dec {
  switch (op) {
    case "+":
      return checked(a.plus(b), a, b);
    case "-":
      return checked(a.minus(b), a, b);
    case "*":
      return checked(a.times(b), a, b);
    case "/":
      if (b.isZero()) return divideByZero(a);
      return checked(a.div(b), a, b);
    case "//": {
      if (b.isZero()) return divideByZero(a);
      const q = checked(a.divToInt(b), a, b);
      if (q.isFinite() && q.abs().gte(PRECISION_LIMIT)) throw arithmeticError();
      return q;
    }
    case "%": {
      if (b.isZero() || !a.isFinite()) throw arithmeticError(); // Python: InvalidOperation
      if (!b.isFinite()) return a;
      if (a.divToInt(b).abs().gte(PRECISION_LIMIT)) throw arithmeticError();
      return checked(a.mod(b), a, b);
    }
    case "**":
      return power(a, b);
  }
}

function compare(op: CompareOp, a: Dec, b: Dec): boolean {
  switch (op) {
    case "==":
      return a.eq(b);
    case "!=":
      return !a.eq(b);
    case "<":
      return a.lt(b);
    case "<=":
      return a.lte(b);
    case ">":
      return a.gt(b);
    case ">=":
      return a.gte(b);
  }
}

/** `round(value, digits)` half-up, like the old `_fn_round` (`quantize(…, ROUND_HALF_UP)`). */
function roundHalfUp(value: Dec, digits: Dec): Dec {
  if (!value.isFinite() || !digits.isFinite()) {
    throw new FormulaError("Error calling 'round' in formula.");
  }
  const places = digits.trunc(); // Python int(): toward zero
  if (places.lt(-6) || places.gt(6)) {
    throw new FormulaError("round() supports between -6 and 6 decimal places.");
  }
  const p = places.toNumber();
  let result: Dec;
  if (p >= 0) {
    result = value.toDecimalPlaces(p, DecimalJs.ROUND_HALF_UP);
  } else {
    const shift = new Exact(`1e${-p}`);
    result = new PyDecimal(
      new Exact(value).div(shift).toDecimalPlaces(0, DecimalJs.ROUND_HALF_UP).times(shift),
    );
  }
  // Python: quantize fails when the coefficient would need more than 28 digits.
  if (!result.isZero() && result.e + p + 1 > 28) {
    throw new FormulaError("Error calling 'round' in formula.");
  }
  return result;
}

export function evaluateNode(node: FormulaNode, variables: Variables): Dec {
  switch (node.type) {
    case "number":
      return node.value;

    case "name": {
      const value = variables.get(node.name);
      if (value === undefined) {
        throw new FormulaError(`Unknown variable '${node.name}' in formula.`, {
          available: [...variables.keys()].sort(),
        });
      }
      return value;
    }

    case "unary": {
      const operand = evaluateNode(node.operand, variables);
      if (node.op === "-") return negate(operand);
      if (node.op === "+") return operand;
      return operand.isZero() ? ONE : ZERO;
    }

    case "binary": {
      const left = evaluateNode(node.left, variables);
      const right = evaluateNode(node.right, variables);
      return binary(node.op, left, right);
    }

    case "compare": {
      let left = evaluateNode(node.first, variables);
      for (const { op, right: rightNode } of node.rest) {
        const right = evaluateNode(rightNode, variables);
        if (!compare(op, left, right)) return ZERO;
        left = right;
      }
      return ONE;
    }

    case "logical":
      for (const value of node.values) {
        const truthy = !evaluateNode(value, variables).isZero();
        if (node.op === "and" && !truthy) return ZERO;
        if (node.op === "or" && truthy) return ONE;
      }
      return node.op === "and" ? ONE : ZERO;

    case "if":
      return evaluateNode(node.test, variables).isZero()
        ? evaluateNode(node.orelse, variables)
        : evaluateNode(node.body, variables);

    case "call": {
      const args = node.args.map((arg) => evaluateNode(arg, variables));
      switch (node.fn) {
        case "min":
          // Like Python's min(): the first of equal values wins.
          return args.reduce((best, x) => (x.lt(best) ? x : best));
        case "max":
          return args.reduce((best, x) => (x.gt(best) ? x : best));
        case "abs":
          return absolute(args[0]!);
        case "round":
          return roundHalfUp(args[0]!, args[1] ?? ZERO);
      }
    }
  }
}
