"""The formula evaluator must be correct AND refuse to execute code."""

from __future__ import annotations

from decimal import Decimal

import pytest

from app.core.exceptions import FormulaEvaluationError
from app.engines.formula import evaluate_formula, validate_formula

CTX = {
    "basic": Decimal("50000"),
    "gross": Decimal("75000"),
    "worked_days": Decimal("20"),
    "working_days": Decimal("22"),
}


@pytest.mark.parametrize(
    "expression,expected",
    [
        ("basic * 0.40", Decimal("20000")),
        ("basic * 12 / 100", Decimal("6000")),
        ("min(basic * 0.12, 1800)", Decimal("1800")),
        ("max(gross - 75000, 0)", Decimal("0")),
        ("abs(0 - basic)", Decimal("50000")),
        ("round(basic / 3, 2)", Decimal("16666.67")),
        ("basic if worked_days > 0 else 0", Decimal("50000")),
        ("basic if worked_days > 100 else 0", Decimal("0")),
        ("(basic + gross) - basic", Decimal("75000")),
        ("2 ** 10", Decimal("1024")),
    ],
)
def test_valid_formulas(expression: str, expected: Decimal):
    assert evaluate_formula(expression, CTX) == expected


def test_prorating_expression():
    result = evaluate_formula("basic * (worked_days / working_days)", CTX)
    assert result == pytest.approx(Decimal("45454.545"), abs=Decimal("0.01"))


@pytest.mark.parametrize(
    "attack",
    [
        '__import__("os").system("echo pwned")',
        'open("secrets.txt").read()',
        "(1).__class__.__bases__",
        "basic.__class__",
        "[x for x in range(10)]",
        "{k: 1 for k in [1]}",
        "lambda: 1",
        'exec("x=1")',
        'eval("1+1")',
        "globals()",
        "locals()",
        "print(basic)",
        "basic.real",
        "()._",
    ],
)
def test_code_execution_is_blocked(attack: str):
    """Every attempt at code execution or attribute access must be rejected."""
    with pytest.raises(FormulaEvaluationError):
        evaluate_formula(attack, CTX)


def test_unknown_variable_is_rejected():
    with pytest.raises(FormulaEvaluationError) as exc:
        evaluate_formula("unknown_variable * 2", CTX)
    assert "unknown_variable" in str(exc.value)


def test_unknown_function_is_rejected():
    with pytest.raises(FormulaEvaluationError):
        evaluate_formula("sqrt(basic)", CTX)


def test_division_by_zero_is_a_formula_error():
    with pytest.raises(FormulaEvaluationError):
        evaluate_formula("basic / 0", CTX)


def test_syntax_error_is_reported_cleanly():
    with pytest.raises(FormulaEvaluationError):
        evaluate_formula("basic * * 2", CTX)


def test_empty_formula_rejected():
    with pytest.raises(FormulaEvaluationError):
        validate_formula("   ")


def test_overlong_formula_rejected():
    with pytest.raises(FormulaEvaluationError):
        validate_formula("1 + " * 200 + "1")
