<!--
ADR 0009: how the payroll engine was ported: a pure package with Python's decimal rules.
Golden tests against the old engine, and the old bugs kept until the owner decides.
-->
# 0009: Porting the payroll engine

**Status:** Accepted, 16 Dec 2026

## Context
The payroll engine is the heart of the product. The old engine (`engines/payroll.py`, `context.py`, `formula.py`, `validation.py`) uses Python's `decimal` module and reads the database itself. The new one must give exactly the same pay to the paisa, run in a worker thread, and be testable without a database.

## Decision
- **`packages/payroll` is pure.** It has no I/O and no database. The API loads the rows and passes plain objects in:
  - the employee
  - the employee's contracts (`resolveContract` picks the one that applies)
  - the schedule
  - the attendance rows
  - the leave requests
  - the structure's rules
  
  The engine returns integer paise / x100 values and a versioned JSON snapshot (`PayslipSnapshot`, `version: 1`). The same code can later run in a `worker_thread` or in the browser for a what-if simulator.
- **Exact decimals with Python's rules.** `PyDecimal` is a decimal.js clone with Python's default context: 28 significant digits, half-even, truncating `//` and `%`, exponent range ±999999. The two kinds of rounding are explicit:
  - `quantizeHalfEven` for the old bare `quantize()` calls
  - `toPaiseHalfUp` for line amounts
- **A hand-written formula language.** It has a tokenizer, a recursive-descent parser and a tree-walking evaluator for the Python expression subset. It never uses `eval` or `new Function`, and allowed functions and their argument counts are checked when the formula is parsed. `parseFormula` / `validateFormula` run when a rule is saved; `formulaVariables` lists the names a formula uses, for UI hints.
- **Golden tests are the proof.** `golden/generate.py` runs the *old* engine through its own services on 500 generated payslips and 4,000 formulas (curated edge cases plus random ones), with a fixed seed. The scenarios cover:
  - every wage type, five schedules plus none
  - joiners, leavers and renewals, with and without gaps
  - draft, cancelled and concurrent contracts
  - all attendance statuses, archived rows, rows outside the period
  - paid, unpaid, hour-based, boundary-crossing and pending leave
  - four structures, plus five broken ones that must fail the same way
  
  `src/golden.test.ts` requires the same lines, amounts, explanations, totals, warnings and day counts, and the same errors with the same messages.
- **Old bugs:** the ones that change pay are **kept** until the owner decides (OLD_APP_MAP §9.1). The ones that only turned a valid formula into an error, or crashed, are **fixed** (§9.2). The golden test lists exactly which old errors may become results.

## Consequences
- Any change to engine maths shows up immediately as golden failures. To change pay on purpose, for example by fixing §9.1, update the generator's expectations deliberately and record why.
- The API must pass *all* of the structure's rules (inactive and archived too), because every code becomes a formula variable. It must load them sorted by `(sequence, created_at)`.
- Contract resolution, payrun validation and the context are pure functions over data the API loads. The API owns the organization scoping of that data.
- 500 payslips compute in well under a second on one thread. `worker_threads` is still planned for the payrun service so the window never stalls.
