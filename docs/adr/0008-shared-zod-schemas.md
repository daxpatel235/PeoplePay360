<!--
ADR 0008: one zod schema per form and API body, shared by the UI and the server.
Wire format: camelCase JSON, money and hours as decimal text, strict bodies, updates without defaults.
-->
# 0008: Shared zod schemas and the wire format

**Status:** Accepted, 14 Dec 2026

## Context
The old app checked request bodies in Pydantic on the server and again, differently, in zod in the browser. Several rules lived only in services (rule codes, schedule days, refusal reasons), so a form could look valid and still fail on save. Step 2 puts one schema per form/API body in `packages/shared/src/schemas/`, imported by both the UI and the Hono server.

## Decision
**Wire format:**
- JSON keys are **camelCase**, matching the Drizzle property names (`hireDate`, `salaryStructureId`). The old API used snake_case; the UI is being moved anyway (step 7).
- **Money, percentages and hours/days are decimal text** (`"30000.00"`, `"12.5"`, `"7.50"`).
  - The schemas turn them into exact integers: paise, thousandths of a percent, hundredths.
  - JSON numbers are refused for these fields, so a float never reaches payroll.
  - Indian (`1,23,456.78`) or international (`123,456.78`) grouping and a leading `₹` are accepted.
  - The limits are the old column sizes: amounts up to ₹999,999,999,999.99, percentages up to 9999.999, day/hour amounts up to 999999.99. Negatives are refused.
- Text is trimmed. An empty optional field becomes `null`. Emails are lower-cased. Times `HH:MM` are stored as `HH:MM:SS`. Dates must be real calendar dates.

**Schema rules:**
- Bodies are **strict**: an unknown key is an error, not silently dropped.
  - A test checks that every body refuses `organizationId`. The organization always comes from the session.
  - Server-owned fields (`takenAmount`, `fileUrl`, `userId`, `weeklyHours`, `duration`) can't be sent.
- **Update schemas never apply defaults.** zod keeps `.default()` inside `.partial()`, so an update built from a create schema would reset fields. Each domain has a field list without defaults: create adds them, update is the partial. A test checks that every `…UpdateSchema` turns `{}` into `{}`.
  - In an update, a missing key means "unchanged" and `null` means "clear".
- Cross-field checks that need the stored record run again on the server after merging. One example is `salaryRuleProblems()`, which checks what each rule type needs, such as an amount for a fixed rule. Another is date order after a partial edit.

**Rules moved from old services into the schemas** (same behaviour, now shown on the form):
- Salary rules:
  - The code must be an identifier and is upper-cased.
  - It can't shadow a payroll variable (`RESERVED_VARIABLES`).
  - Each computation type must have the fields it needs.
- Working schedule days:
  - A working day needs a start and an end time, and the end must be after the start.
  - The break can't be longer than the working time.
  - Each weekday can appear only once.
- Attendance corrections must give a reason. Leave refusals must give a reason.
- A single leave request can span at most 366 days.

**New checks (not in the old app):**
- PAN (`ABCDE1234F`) and IFSC (`HDFC0001245`) formats. The demo seed already uses valid formats.
- The salary-structure currency must be `INR`.
- Resume links must be http(s).
- Percentages and amounts can't be negative.
- Duplicate rule codes in one structure, and duplicate employees in a payrun, are refused.

**Removed from bodies:**
- `avatarUrl`: avatars will arrive through an upload, like documents.
- `status` on an allocation edit: cancel/reinstate carry the balance checks.
- `code` on a rule edit: payslip lines and formulas refer to the code.

## Consequences
- ✅ The UI and server can't disagree: the same object validates the form and the request.
- ✅ Services receive DB-ready integers, so there is no money parsing in service code.
- ⚠️ Every response must format integers back into text (`toRupeeString`, `toPercentString`, `toHundredthsString`). Step 4 adds response helpers.
- ⚠️ Formula syntax is checked by the parser in `packages/payroll` (step 3), not here. The rule schema only checks presence and length (≤ 500).
