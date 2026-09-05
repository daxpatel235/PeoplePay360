"""Multi-tenant scoping helpers.

Every service in this app takes an `organization_id` in its constructor
(see app.core.dependencies.CurrentOrgId) and must apply
`scoped(stmt, Model, organization_id)` - or an equivalent explicit
`.where(Model.organization_id == organization_id)` - to every query against
an OrgScopedMixin table. There is no database-level row-security net in
SQLite/dev: tenant isolation is an application-layer contract enforced here
and at each call site, not by the database itself.

Tables reached only through an already-scoped parent (salary_rules via
salary_structures, payslip_lines via payslips, time_off_allocations/requests
via employees, payments/email_delivery_logs via payslips) do not carry their
own organization_id - scoping the parent join is enough and avoids a
denormalized column that could drift from it.
"""

from __future__ import annotations

import uuid

from sqlalchemy import Select


def scoped(stmt: Select, model: type, organization_id: uuid.UUID) -> Select:
    """Adds `model.organization_id == organization_id` to a select statement.

    `model` must use OrgScopedMixin. Centralised so every service applies
    the exact same filter shape - no place in the codebase should write
    `.where(Model.organization_id == ...)` by hand except this function.
    """
    return stmt.where(model.organization_id == organization_id)
