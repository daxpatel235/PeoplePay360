<!--
ADR 0003: money is a whole number of paise everywhere: database, API, engine and UI.
Decimal text on the wire, BigInt maths, and half-up rounding only at line level.
-->
# 0003: Money as integer paise

**Status:** Accepted, 14 Dec 2026

## Context
JavaScript numbers are binary floats: `0.1 + 0.2 !== 0.3`. A payroll that is off by one paisa fails reconciliation with the bank file and loses the customer's trust.
The old Python app used `Decimal` with 2 places and `ROUND_HALF_UP`. The new engine must match its output exactly (golden tests).

## Decision
- Store, send and add money as **whole paise** (`Paise`, a branded integer type; ₹1 = 100 paise). The database columns are `INTEGER`.
- Percentages are **thousandths of a percent** (`MilliPercent`; 12.5% = 12 500), matching the old `percentage(7,3)`.
- Multiplication and division go through **BigInt** and are rounded **half-up, ties away from zero** (Python `ROUND_HALF_UP`), **once, at line level**.
- The formula evaluator works in exact decimals (decimal.js) and converts to paise only when a line is output.
- Text input is parsed from strings (never `parseFloat`). More than 2 decimals is an error, not silent rounding.
- Helpers live in `packages/shared/src/money.ts` and are fully unit-tested.

## Consequences
- ✅ Exact sums. Totals always equal the sum of their lines.
- ✅ Safe up to ±₹90 lakh crore (`Number.MAX_SAFE_INTEGER` paise). Helpers throw instead of losing precision.
- ⚠️ Every display and API boundary must format and parse explicitly (`formatINR`, `toRupeeString`, `parseRupees`).
