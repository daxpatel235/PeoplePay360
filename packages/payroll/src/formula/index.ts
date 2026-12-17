/**
 * The salary-rule formula language: a safe, exact subset of Python expressions.
 * `parseFormula`, `validateFormula` (used when a rule is saved), `formulaVariables`, `evaluateFormula`.
 *
 *   numbers, variables, + - * / // % **, unary - + not, == != < <= > >= (chained),
 *   and, or, `a if cond else b`, min(), max(), abs(), round(x, digits)
 *
 * Formulas are untrusted input. They are tokenized and parsed by hand (no `eval`, no
 * `new Function`) and evaluated with 28-digit decimals exactly like the old Python engine.
 */
import { FORMULA_MAX_LENGTH } from "@peoplepay360/shared";
import { FormulaError } from "../errors.js";
import type { Dec } from "../decimal.js";
import { evaluateNode, type Variables } from "./evaluator.js";
import { parse, type FormulaNode } from "./parser.js";

export { ALLOWED_FUNCTIONS, type FormulaNode } from "./parser.js";
export { MAX_EXPONENT, type Variables } from "./evaluator.js";

/**
 * Parses a formula and checks its structure without evaluating it: syntax, allowed functions and
 * their argument counts. Throws `FormulaError`. Use when a FORMULA rule is saved.
 *
 * Stricter than the old `validate_formula`, which let `foo(1)`, `min(1)` and `None` through to
 * fail later in the middle of a payrun.
 */
export function parseFormula(source: string): FormulaNode {
  if (source.trim() === "") throw new FormulaError("Formula is empty.");
  if ([...source].length > FORMULA_MAX_LENGTH) {
    throw new FormulaError(`Formula exceeds the maximum length of ${FORMULA_MAX_LENGTH}.`);
  }
  return parse(source);
}

/** `parseFormula` without the result. */
export function validateFormula(source: string): void {
  parseFormula(source);
}

/** Every variable name a formula refers to, sorted. Lets the UI warn about unknown names on save. */
export function formulaVariables(source: string): string[] {
  const names = new Set<string>();
  const visit = (node: FormulaNode): void => {
    switch (node.type) {
      case "number":
        return;
      case "name":
        names.add(node.name);
        return;
      case "unary":
        return visit(node.operand);
      case "binary":
        visit(node.left);
        return visit(node.right);
      case "compare":
        visit(node.first);
        return node.rest.forEach((r) => visit(r.right));
      case "logical":
        return node.values.forEach(visit);
      case "if":
        visit(node.test);
        visit(node.body);
        return visit(node.orelse);
      case "call":
        return node.args.forEach(visit);
    }
  };
  visit(parseFormula(source));
  return [...names].sort();
}

/** Evaluates a formula against named values. The result is unrounded; callers round at line level. */
export function evaluateFormula(source: string, variables: Variables): Dec {
  return evaluateNode(parseFormula(source), variables);
}
