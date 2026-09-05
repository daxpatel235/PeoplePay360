"""Safe arithmetic formula evaluator for salary rules.

Salary rule formulas come from the database and are editable through the UI, so
they are untrusted input. Python's ``eval`` would allow arbitrary code
execution; instead this module parses the expression to an AST and walks it,
permitting only a small whitelist of arithmetic nodes, named variables from the
calculation context, and a few numeric helper functions.

Anything else - attribute access, subscripts, calls to unknown names, lambdas,
comprehensions, imports - is rejected before evaluation.
"""

from __future__ import annotations

import ast
from decimal import Decimal, DivisionByZero, InvalidOperation
from typing import Any, Mapping

from app.core.exceptions import FormulaEvaluationError

# Only these AST node types may appear anywhere in a formula.
_ALLOWED_NODES: tuple[type[ast.AST], ...] = (
    ast.Expression,
    ast.BinOp,
    ast.UnaryOp,
    ast.Compare,
    ast.BoolOp,
    ast.IfExp,
    ast.Name,
    ast.Load,
    ast.Constant,
    ast.Call,
    # operators
    ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow,
    ast.USub, ast.UAdd,
    ast.Eq, ast.NotEq, ast.Lt, ast.LtE, ast.Gt, ast.GtE,
    ast.And, ast.Or, ast.Not,
)

_BIN_OPS: dict[type[ast.AST], Any] = {
    ast.Add: lambda a, b: a + b,
    ast.Sub: lambda a, b: a - b,
    ast.Mult: lambda a, b: a * b,
    ast.Div: lambda a, b: a / b,
    ast.FloorDiv: lambda a, b: a // b,
    ast.Mod: lambda a, b: a % b,
    ast.Pow: lambda a, b: a ** b,
}

_CMP_OPS: dict[type[ast.AST], Any] = {
    ast.Eq: lambda a, b: a == b,
    ast.NotEq: lambda a, b: a != b,
    ast.Lt: lambda a, b: a < b,
    ast.LtE: lambda a, b: a <= b,
    ast.Gt: lambda a, b: a > b,
    ast.GtE: lambda a, b: a >= b,
}


def _fn_min(*args: Decimal) -> Decimal:
    return min(args)


def _fn_max(*args: Decimal) -> Decimal:
    return max(args)


def _fn_abs(value: Decimal) -> Decimal:
    return abs(value)


def _fn_round(value: Decimal, digits: Decimal | int = 0) -> Decimal:
    return Decimal(round(value, int(digits)))


ALLOWED_FUNCTIONS: dict[str, Any] = {
    "min": _fn_min,
    "max": _fn_max,
    "abs": _fn_abs,
    "round": _fn_round,
}


def _to_decimal(value: Any) -> Decimal:
    if isinstance(value, Decimal):
        return value
    if isinstance(value, bool):
        return Decimal(1) if value else Decimal(0)
    if isinstance(value, (int, float, str)):
        try:
            return Decimal(str(value))
        except InvalidOperation as exc:
            raise FormulaEvaluationError(f"Value {value!r} is not numeric.") from exc
    raise FormulaEvaluationError(f"Unsupported value type: {type(value).__name__}.")


class _Evaluator(ast.NodeVisitor):
    def __init__(self, variables: Mapping[str, Any]) -> None:
        self.variables = variables

    def generic_visit(self, node: ast.AST) -> Any:
        raise FormulaEvaluationError(
            f"Expression element '{type(node).__name__}' is not allowed in formulas."
        )

    def visit_Expression(self, node: ast.Expression) -> Any:
        return self.visit(node.body)

    def visit_Constant(self, node: ast.Constant) -> Any:
        if isinstance(node.value, bool):
            return Decimal(1) if node.value else Decimal(0)
        if isinstance(node.value, (int, float)):
            return Decimal(str(node.value))
        raise FormulaEvaluationError("Only numeric literals are allowed in formulas.")

    def visit_Name(self, node: ast.Name) -> Any:
        if node.id in self.variables:
            return _to_decimal(self.variables[node.id])
        raise FormulaEvaluationError(
            f"Unknown variable '{node.id}' in formula.",
            details={"available": sorted(self.variables)},
        )

    def visit_BinOp(self, node: ast.BinOp) -> Any:
        op = _BIN_OPS.get(type(node.op))
        if op is None:
            raise FormulaEvaluationError("Unsupported arithmetic operator.")
        left = _to_decimal(self.visit(node.left))
        right = _to_decimal(self.visit(node.right))
        try:
            return op(left, right)
        except (DivisionByZero, ZeroDivisionError) as exc:
            raise FormulaEvaluationError("Division by zero in formula.") from exc
        except (InvalidOperation, OverflowError) as exc:
            raise FormulaEvaluationError("Arithmetic error in formula.") from exc

    def visit_UnaryOp(self, node: ast.UnaryOp) -> Any:
        operand = self.visit(node.operand)
        if isinstance(node.op, ast.USub):
            return -_to_decimal(operand)
        if isinstance(node.op, ast.UAdd):
            return _to_decimal(operand)
        if isinstance(node.op, ast.Not):
            return Decimal(0) if _to_decimal(operand) else Decimal(1)
        raise FormulaEvaluationError("Unsupported unary operator.")

    def visit_Compare(self, node: ast.Compare) -> Any:
        left = _to_decimal(self.visit(node.left))
        for operator, comparator in zip(node.ops, node.comparators):
            op = _CMP_OPS.get(type(operator))
            if op is None:
                raise FormulaEvaluationError("Unsupported comparison operator.")
            right = _to_decimal(self.visit(comparator))
            if not op(left, right):
                return Decimal(0)
            left = right
        return Decimal(1)

    def visit_BoolOp(self, node: ast.BoolOp) -> Any:
        values = [_to_decimal(self.visit(v)) for v in node.values]
        if isinstance(node.op, ast.And):
            return Decimal(1) if all(v != 0 for v in values) else Decimal(0)
        return Decimal(1) if any(v != 0 for v in values) else Decimal(0)

    def visit_IfExp(self, node: ast.IfExp) -> Any:
        condition = _to_decimal(self.visit(node.test))
        return self.visit(node.body) if condition != 0 else self.visit(node.orelse)

    def visit_Call(self, node: ast.Call) -> Any:
        # Only bare names may be called - blocks obj.method() style access.
        if not isinstance(node.func, ast.Name):
            raise FormulaEvaluationError("Only simple function calls are allowed.")
        fn = ALLOWED_FUNCTIONS.get(node.func.id)
        if fn is None:
            raise FormulaEvaluationError(
                f"Function '{node.func.id}' is not allowed in formulas.",
                details={"allowed": sorted(ALLOWED_FUNCTIONS)},
            )
        if node.keywords:
            raise FormulaEvaluationError("Keyword arguments are not allowed in formulas.")
        args = [_to_decimal(self.visit(a)) for a in node.args]
        try:
            return _to_decimal(fn(*args))
        except FormulaEvaluationError:
            raise
        except Exception as exc:
            raise FormulaEvaluationError(
                f"Error calling '{node.func.id}' in formula."
            ) from exc


def validate_formula(expression: str) -> None:
    """Parse and structurally validate a formula without evaluating it."""
    if not expression or not expression.strip():
        raise FormulaEvaluationError("Formula is empty.")
    if len(expression) > 500:
        raise FormulaEvaluationError("Formula exceeds the maximum length of 500.")

    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError as exc:
        raise FormulaEvaluationError(f"Formula syntax error: {exc.msg}.") from exc

    for node in ast.walk(tree):
        if not isinstance(node, _ALLOWED_NODES):
            raise FormulaEvaluationError(
                f"Expression element '{type(node).__name__}' is not allowed in formulas."
            )


def evaluate_formula(expression: str, variables: Mapping[str, Any]) -> Decimal:
    """Safely evaluate ``expression`` against ``variables``.

    Raises FormulaEvaluationError for anything unsafe, unknown or non-numeric.
    """
    validate_formula(expression)
    tree = ast.parse(expression, mode="eval")
    result = _Evaluator(variables).visit(tree)
    return _to_decimal(result)
