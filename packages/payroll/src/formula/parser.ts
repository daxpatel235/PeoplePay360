/**
 * Recursive-descent parser for the formula language, with Python's grammar and precedence.
 * Conditionals, and/or/not, chained comparisons, arithmetic, powers and min/max/abs/round calls.
 *
 * Grammar (lowest precedence first):
 *
 *   expr       := or_expr ["if" or_expr "else" expr]
 *   or_expr    := and_expr ("or" and_expr)*
 *   and_expr   := not_expr ("and" not_expr)*
 *   not_expr   := "not" not_expr | comparison
 *   comparison := arith (("==" | "!=" | "<" | "<=" | ">" | ">=") arith)*     (chained)
 *   arith      := term (("+" | "-") term)*
 *   term       := factor (("*" | "/" | "//" | "%") factor)*
 *   factor     := ("+" | "-") factor | power
 *   power      := primary ["**" factor]                                      (right-assoc)
 *   primary    := number | True | False | name | name "(" args ")" | "(" expr ")"
 */
import { FormulaError } from "../errors.js";
import { PyDecimal, type Dec } from "../decimal.js";
import { tokenize, type Token } from "./lexer.js";

export type BinaryOp = "+" | "-" | "*" | "/" | "//" | "%" | "**";
export type CompareOp = "==" | "!=" | "<" | "<=" | ">" | ">=";
export type FunctionName = "min" | "max" | "abs" | "round";

export type FormulaNode =
  | { type: "number"; value: Dec }
  | { type: "name"; name: string }
  | { type: "unary"; op: "-" | "+" | "not"; operand: FormulaNode }
  | { type: "binary"; op: BinaryOp; left: FormulaNode; right: FormulaNode }
  | { type: "compare"; first: FormulaNode; rest: { op: CompareOp; right: FormulaNode }[] }
  | { type: "logical"; op: "and" | "or"; values: FormulaNode[] }
  | { type: "if"; test: FormulaNode; body: FormulaNode; orelse: FormulaNode }
  | { type: "call"; fn: FunctionName; args: FormulaNode[] };

/** The only callable functions, with their accepted argument counts. */
export const ALLOWED_FUNCTIONS: Readonly<Record<FunctionName, { min: number; max: number }>> = {
  abs: { min: 1, max: 1 },
  // The old `_fn_min(*args)` called min(args), so a single value was accepted.
  max: { min: 1, max: Infinity },
  min: { min: 1, max: Infinity },
  round: { min: 1, max: 2 },
};

const COMPARE_OPS = new Set<string>(["==", "!=", "<", "<=", ">", ">="]);
/** Brackets and calls nest at most this deep (Python's own parser stops near 200). */
const MAX_DEPTH = 100;

function isFunctionName(name: string): name is FunctionName {
  return Object.hasOwn(ALLOWED_FUNCTIONS, name);
}

/** Converts a literal exactly like the old `Decimal(str(python_value))`. */
function parseNumberLiteral(text: string): Dec {
  const clean = text.replaceAll("_", "");
  if (/^0[xXoObB]/.test(clean)) return new PyDecimal(BigInt(clean));
  if (/^\d+$/.test(clean)) {
    if (/^0+[1-9]/.test(clean)) {
      throw new FormulaError(
        "Formula syntax error: leading zeros in whole numbers are not permitted.",
      );
    }
    return new PyDecimal(BigInt(clean));
  }
  // A float literal: Python stored it as a binary float, then Decimal(str(float)). JavaScript's
  // shortest round-trip formatting gives the same digits, so the value is identical.
  // Like Python, a float literal too large for a double (1e400) becomes Infinity.
  return new PyDecimal(Number(clean));
}

class Parser {
  private index = 0;
  private depth = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): FormulaNode {
    const node = this.expr();
    const next = this.peek();
    if (next.kind === ",")
      throw new FormulaError("Expression element 'Tuple' is not allowed in formulas.");
    if (next.kind !== "eof") throw this.syntaxError(next);
    return node;
  }

  private peek(): Token {
    return this.tokens[this.index]!;
  }

  private advance(): Token {
    return this.tokens[this.index++]!;
  }

  private isKeyword(word: string): boolean {
    const t = this.peek();
    return t.kind === "keyword" && t.text === word;
  }

  private isOp(...ops: string[]): boolean {
    const t = this.peek();
    return t.kind === "op" && ops.includes(t.text);
  }

  private syntaxError(token: Token): FormulaError {
    const what = token.kind === "eof" ? "unexpected end of formula" : `unexpected '${token.text}'`;
    return new FormulaError(`Formula syntax error: ${what}.`, { position: token.pos });
  }

  private enter(): void {
    if (++this.depth > MAX_DEPTH) throw new FormulaError("Formula is nested too deeply.");
  }

  private expr(): FormulaNode {
    const body = this.orExpr();
    if (!this.isKeyword("if")) return body;
    this.advance();
    const test = this.orExpr();
    if (!this.isKeyword("else")) throw this.syntaxError(this.peek());
    this.advance();
    this.enter();
    const orelse = this.expr();
    this.depth--;
    return { type: "if", test, body, orelse };
  }

  private orExpr(): FormulaNode {
    const values = [this.andExpr()];
    while (this.isKeyword("or")) {
      this.advance();
      values.push(this.andExpr());
    }
    return values.length === 1 ? values[0]! : { type: "logical", op: "or", values };
  }

  private andExpr(): FormulaNode {
    const values = [this.notExpr()];
    while (this.isKeyword("and")) {
      this.advance();
      values.push(this.notExpr());
    }
    return values.length === 1 ? values[0]! : { type: "logical", op: "and", values };
  }

  private notExpr(): FormulaNode {
    if (!this.isKeyword("not")) return this.comparison();
    this.advance();
    this.enter();
    const operand = this.notExpr();
    this.depth--;
    return { type: "unary", op: "not", operand };
  }

  private comparison(): FormulaNode {
    const first = this.arith();
    const rest: { op: CompareOp; right: FormulaNode }[] = [];
    while (this.peek().kind === "op" && COMPARE_OPS.has(this.peek().text)) {
      const op = this.advance().text as CompareOp;
      rest.push({ op, right: this.arith() });
    }
    return rest.length === 0 ? first : { type: "compare", first, rest };
  }

  private arith(): FormulaNode {
    let left = this.term();
    while (this.isOp("+", "-")) {
      const op = this.advance().text as BinaryOp;
      left = { type: "binary", op, left, right: this.term() };
    }
    return left;
  }

  private term(): FormulaNode {
    let left = this.factor();
    while (this.isOp("*", "/", "//", "%")) {
      const op = this.advance().text as BinaryOp;
      left = { type: "binary", op, left, right: this.factor() };
    }
    return left;
  }

  private factor(): FormulaNode {
    if (!this.isOp("+", "-")) return this.power();
    const op = this.advance().text as "+" | "-";
    this.enter();
    const operand = this.factor();
    this.depth--;
    return { type: "unary", op, operand };
  }

  private power(): FormulaNode {
    const base = this.primary();
    if (!this.isOp("**")) return base;
    this.advance();
    this.enter();
    const exponent = this.factor();
    this.depth--;
    return { type: "binary", op: "**", left: base, right: exponent };
  }

  private primary(): FormulaNode {
    const token = this.advance();
    let node: FormulaNode;
    switch (token.kind) {
      case "number":
        node = { type: "number", value: parseNumberLiteral(token.text) };
        break;
      case "keyword":
        if (token.text === "True") node = { type: "number", value: new PyDecimal(1) };
        else if (token.text === "False") node = { type: "number", value: new PyDecimal(0) };
        else if (token.text === "None") {
          throw new FormulaError("Only numeric literals are allowed in formulas.");
        } else throw this.syntaxError(token);
        break;
      case "name":
        node =
          this.peek().kind === "(" ? this.call(token.text) : { type: "name", name: token.text };
        break;
      case "(": {
        if (this.peek().kind === ")") {
          throw new FormulaError("Expression element 'Tuple' is not allowed in formulas.");
        }
        this.enter();
        node = this.expr();
        this.depth--;
        if (this.peek().kind === ",") {
          throw new FormulaError("Expression element 'Tuple' is not allowed in formulas.");
        }
        if (this.peek().kind !== ")") throw this.syntaxError(this.peek());
        this.advance();
        break;
      }
      default:
        throw this.syntaxError(token);
    }
    if (this.peek().kind === "(") {
      // e.g. `(1)(2)` or `min(1, 2)(3)`: only a bare allowed name may be called.
      throw new FormulaError("Only simple function calls are allowed.");
    }
    return node;
  }

  private call(name: string): FormulaNode {
    if (!isFunctionName(name)) {
      throw new FormulaError(`Function '${name}' is not allowed in formulas.`, {
        allowed: Object.keys(ALLOWED_FUNCTIONS).sort(),
      });
    }
    this.advance(); // "("
    this.enter();
    const args: FormulaNode[] = [];
    while (this.peek().kind !== ")") {
      if (this.isOp("*"))
        throw new FormulaError("Expression element 'Starred' is not allowed in formulas.");
      if (this.isOp("**")) throw new FormulaError("Keyword arguments are not allowed in formulas.");
      if (this.peek().kind === "name" && this.tokens[this.index + 1]?.text === "=") {
        throw new FormulaError("Keyword arguments are not allowed in formulas.");
      }
      args.push(this.expr());
      if (this.peek().kind === ",") this.advance();
      else if (this.peek().kind !== ")") throw this.syntaxError(this.peek());
    }
    this.advance(); // ")"
    this.depth--;

    const arity = ALLOWED_FUNCTIONS[name];
    if (args.length < arity.min || args.length > arity.max) {
      const expected =
        arity.max === Infinity
          ? `at least ${arity.min} values`
          : arity.min === arity.max
            ? `exactly ${arity.min} value`
            : `${arity.min} or ${arity.max} values`;
      throw new FormulaError(`Error calling '${name}' in formula: it takes ${expected}.`);
    }
    return { type: "call", fn: name, args };
  }
}

export function parse(source: string): FormulaNode {
  return new Parser(tokenize(source)).parse();
}
