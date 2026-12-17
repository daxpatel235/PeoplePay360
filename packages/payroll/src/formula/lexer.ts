/**
 * Tokenizer for the formula language: the arithmetic subset of Python expressions.
 *
 * The input is untrusted text from the UI. Nothing here (or in the parser/evaluator) ever calls
 * `eval` or `new Function`; unknown characters are rejected with a clear message.
 */
import { FormulaError } from "../errors.js";

export type TokenKind = "number" | "name" | "keyword" | "op" | "(" | ")" | "," | "eof";

export interface Token {
  kind: TokenKind;
  /** Source text: the operator, name, keyword or the number literal as written. */
  text: string;
  /** Code-unit offset into the formula, for error messages. */
  pos: number;
}

/** Keywords that have a meaning in formulas. */
export const FORMULA_KEYWORDS = new Set([
  "and",
  "or",
  "not",
  "if",
  "else",
  "True",
  "False",
  "None",
]);

/**
 * Other Python keywords: they produce a clear "not allowed" error instead of being read as
 * variable names.
 */
const OTHER_PYTHON_KEYWORDS = new Set([
  "in",
  "is",
  "lambda",
  "for",
  "while",
  "import",
  "from",
  "as",
  "def",
  "class",
  "return",
  "yield",
  "await",
  "async",
  "del",
  "global",
  "nonlocal",
  "pass",
  "break",
  "continue",
  "try",
  "except",
  "finally",
  "raise",
  "with",
  "assert",
  "elif",
]);

/** Longest first. A lone `=` is tokenized so the parser can report keyword arguments clearly. */
const OPERATORS = ["**", "//", "==", "!=", "<=", ">=", "<", ">", "+", "-", "*", "/", "%", "="];

/** Python operators we deliberately do not support, with the old error's node name. */
const FORBIDDEN_OPERATORS: [string, string][] = [
  ["<<", "LShift"],
  [">>", "RShift"],
  ["&", "BitAnd"],
  ["|", "BitOr"],
  ["^", "BitXor"],
  ["~", "Invert"],
  ["@", "MatMult"],
  [":=", "NamedExpr"],
];

const NAME_START = /[A-Za-z_]/;
const NAME = /[A-Za-z_][A-Za-z0-9_]*/y;
const HEX = /0[xX](?:_?[0-9a-fA-F])+/y;
const OCT = /0[oO](?:_?[0-7])+/y;
const BIN = /0[bB](?:_?[01])+/y;
// Python decimal/float literal: digitpart [. [digitpart]] [exponent] | . digitpart [exponent]
const DECIMAL = /(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?/y;

function syntaxError(message: string, pos: number): FormulaError {
  return new FormulaError(`Formula syntax error: ${message}.`, { position: pos });
}

function matchAt(pattern: RegExp, text: string, pos: number): string | null {
  pattern.lastIndex = pos;
  const match = pattern.exec(text);
  return match ? match[0] : null;
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let pos = 0;
  while (pos < source.length) {
    const ch = source[pos]!;

    // Whitespace (including newlines) separates tokens anywhere. The old app rejected a leading
    // space ("unexpected indent") and line breaks outside brackets; accepting them is harmless.
    if (/\s/.test(ch)) {
      pos++;
      continue;
    }

    if (ch === "(" || ch === ")" || ch === ",") {
      tokens.push({ kind: ch, text: ch, pos });
      pos++;
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(source[pos + 1] ?? ""))) {
      const literal =
        matchAt(HEX, source, pos) ??
        matchAt(OCT, source, pos) ??
        matchAt(BIN, source, pos) ??
        matchAt(DECIMAL, source, pos);
      if (literal === null) throw syntaxError("invalid number", pos);
      const end = pos + literal.length;
      const next = source[end] ?? "";
      if (next === "j" || next === "J") {
        throw new FormulaError("Only numeric literals are allowed in formulas.");
      }
      if (NAME_START.test(next) || /[0-9]/.test(next)) {
        // Python allows `1if x else 2`, but not `12abc`.
        const word = matchAt(NAME, source, end) ?? "";
        if (!FORMULA_KEYWORDS.has(word) && !OTHER_PYTHON_KEYWORDS.has(word)) {
          throw syntaxError("invalid decimal literal", pos);
        }
      }
      tokens.push({ kind: "number", text: literal, pos });
      pos = end;
      continue;
    }

    if (NAME_START.test(ch)) {
      const word = matchAt(NAME, source, pos)!;
      if (source[pos + word.length] === "'" || source[pos + word.length] === '"') {
        // String prefixes such as f"…" or b'…'.
        throw new FormulaError("Only numeric literals are allowed in formulas.");
      }
      if (OTHER_PYTHON_KEYWORDS.has(word)) {
        throw new FormulaError(`'${word}' is not allowed in formulas.`);
      }
      tokens.push({ kind: FORMULA_KEYWORDS.has(word) ? "keyword" : "name", text: word, pos });
      pos += word.length;
      continue;
    }

    if (ch === "'" || ch === '"') {
      throw new FormulaError("Only numeric literals are allowed in formulas.");
    }

    const forbidden = FORBIDDEN_OPERATORS.find(([op]) => source.startsWith(op, pos));
    if (forbidden) {
      throw new FormulaError(`Expression element '${forbidden[1]}' is not allowed in formulas.`);
    }

    const op = OPERATORS.find((o) => source.startsWith(o, pos));
    if (op) {
      tokens.push({ kind: "op", text: op, pos });
      pos += op.length;
      continue;
    }

    if (ch === ".")
      throw new FormulaError("Expression element 'Attribute' is not allowed in formulas.");
    if (ch === "[" || ch === "]") {
      throw new FormulaError("Square brackets (lists and subscripts) are not allowed in formulas.");
    }
    if (ch === "{" || ch === "}") {
      throw new FormulaError("Curly brackets (sets and dicts) are not allowed in formulas.");
    }
    throw syntaxError(`unexpected character '${ch}'`, pos);
  }
  tokens.push({ kind: "eof", text: "", pos: source.length });
  return tokens;
}
