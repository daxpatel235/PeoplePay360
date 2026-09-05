"""Roles & Access: a strict, non-overlapping two-tier hierarchy.

HR Manager manages HR Payroll Managers only (role, permissions, active
status) and gets a read-only, grouped view of every HR Payroll User. Each
HR Payroll Manager manages only the HR Payroll Users assigned to them
(User.managed_by_id) - never another manager's team, and never promotes
anyone to HR Payroll Manager themselves.
"""

from __future__ import annotations

import pytest

from app.core.exceptions import (
    NotFoundError,
    PermissionDeniedError,
    ValidationError,
)
from app.core.permissions import ALL_PERMISSIONS, P, PERMISSION_DESCRIPTIONS, ROLE_PERMISSIONS
from app.core.security import hash_password
from app.models.auth import Permission, Role, User
from app.models.enums import RoleName
from app.services.user_management_service import UserManagementService


@pytest.fixture()
def rbac(db, org):
    """Seeds every role + permission so User.permission_codes resolves fully."""
    perms = {}
    for code in sorted(ALL_PERMISSIONS):
        p = Permission(code=code, description=PERMISSION_DESCRIPTIONS.get(code, code))
        db.add(p)
        perms[code] = p
    db.flush()

    roles = {}
    for role_name, codes in ROLE_PERMISSIONS.items():
        role = Role(name=str(role_name), description=f"{role_name}")
        role.permissions = [perms[c] for c in sorted(codes)]
        db.add(role)
        roles[str(role_name)] = role
    db.flush()
    return roles


def _make_user(db, email, roles=None, organization_id=None, managed_by_id=None) -> User:
    user = User(
        organization_id=organization_id,
        managed_by_id=managed_by_id,
        email=email, full_name=email.split("@")[0], hashed_password=hash_password("x"),
        is_active=True,
    )
    if roles:
        user.roles = roles
    db.add(user)
    db.flush()
    return user


# -- listing: HR Manager sees only HR Payroll Managers -----------------------


def test_hr_manager_sees_only_payroll_managers(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_user = _make_user(
        db, "user@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager.id,
    )
    db.commit()

    listed = UserManagementService(db, org.id).list_manageable(acting_user=manager)
    listed_ids = {u.id for u in listed}

    assert payroll_manager.id in listed_ids
    assert payroll_user.id not in listed_ids
    assert manager.id not in listed_ids


def test_payroll_manager_sees_only_their_own_users(db, org, rbac):
    payroll_manager_a = _make_user(
        db, "pm-a@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_manager_b = _make_user(
        db, "pm-b@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    user_a = _make_user(
        db, "user-a@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager_a.id,
    )
    user_b = _make_user(
        db, "user-b@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager_b.id,
    )
    db.commit()

    listed = UserManagementService(db, org.id).list_manageable(acting_user=payroll_manager_a)
    listed_ids = {u.id for u in listed}

    assert user_a.id in listed_ids
    assert user_b.id not in listed_ids
    assert payroll_manager_b.id not in listed_ids


def test_list_payroll_roster_shows_every_payroll_user_for_hr_manager(db, org, rbac):
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_user = _make_user(
        db, "user@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager.id,
    )
    db.commit()

    roster = UserManagementService(db, org.id).list_payroll_roster()
    assert {u.id for u in roster} == {payroll_user.id}
    assert roster[0].managed_by_id == payroll_manager.id


def test_list_payroll_managers_returns_active_managers_only(db, org, rbac):
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    db.commit()

    managers = UserManagementService(db, org.id).list_payroll_managers()
    assert {m.id for m in managers} == {payroll_manager.id}


# -- self-service baseline ----------------------------------------------------


def test_user_with_no_role_still_has_self_service_permissions(db, org, rbac):
    baseline = _make_user(db, "baseline@test.com", organization_id=org.id)
    db.commit()

    codes = baseline.permission_codes
    assert P.OWN_PROFILE_READ in codes
    assert P.OWN_PAYSLIP_READ in codes
    assert P.EMPLOYEE_READ not in codes
    assert P.PAYRUN_CREATE not in codes


def test_role_permissions_include_self_service_baseline(db, org, rbac):
    """HR_PAYROLL_USER is purely self-service - it adds nothing beyond the
    baseline every user already has, so its permission set is identical to
    a roleless baseline user's. Org-wide payroll-ops permissions like
    EMPLOYEE_READ live only on HR_PAYROLL_MANAGER."""
    payroll_manager = _make_user(db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id)
    payroll_user = _make_user(
        db, "user@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager.id,
    )
    db.commit()

    codes = payroll_user.permission_codes
    assert P.OWN_PROFILE_READ in codes  # baseline
    assert P.EMPLOYEE_READ not in codes  # no org-wide grant on this role anymore
    assert P.PAYRUN_CREATE not in codes


# -- role assignment: HR Manager <-> HR Payroll Manager -----------------------


def test_hr_manager_assigns_payroll_manager_role(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    baseline = _make_user(db, "baseline@test.com", organization_id=org.id)
    db.commit()

    service = UserManagementService(db, org.id)
    service.assign_role(baseline, RoleName.HR_PAYROLL_MANAGER, acting_user=manager)
    db.commit()

    assert RoleName.HR_PAYROLL_MANAGER in baseline.role_names
    assert baseline.managed_by_id is None


def test_hr_manager_cannot_assign_payroll_user_role_directly(db, org, rbac):
    """That tier is fully delegated to each Payroll Manager."""
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    baseline = _make_user(db, "baseline@test.com", organization_id=org.id)
    db.commit()

    with pytest.raises(ValidationError):
        UserManagementService(db, org.id).assign_role(
            baseline, RoleName.HR_PAYROLL_USER, acting_user=manager
        )


def test_assign_role_none_clears_role_to_baseline(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    db.commit()

    service = UserManagementService(db, org.id)
    service.assign_role(payroll_manager, None, acting_user=manager)
    db.commit()

    assert payroll_manager.roles == []
    assert payroll_manager.permission_codes == set(
        c for c in ALL_PERMISSIONS if c.startswith("own:")
    )


def test_assign_role_rejects_unassignable_role(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    baseline = _make_user(db, "baseline@test.com", organization_id=org.id)
    db.commit()

    with pytest.raises(ValidationError):
        UserManagementService(db, org.id).assign_role(
            baseline, RoleName.HR_MANAGER, acting_user=manager
        )


def test_cannot_change_own_role(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).assign_role(
            manager, RoleName.HR_PAYROLL_MANAGER, acting_user=manager
        )


def test_cannot_change_another_hr_managers_role(db, org, rbac):
    manager_a = _make_user(db, "a@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    manager_b = _make_user(db, "b@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).assign_role(
            manager_b, RoleName.HR_PAYROLL_MANAGER, acting_user=manager_a
        )


def test_assign_unknown_role_name_raises_validation_error(db, org, rbac):
    """ASSIGNABLE_ROLES_FOR_HR_MANAGER only lists real role names, but guard
    the DB lookup too."""
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    baseline = _make_user(db, "baseline@test.com", organization_id=org.id)
    db.commit()

    with pytest.raises(ValidationError):
        UserManagementService(db, org.id).assign_role(baseline, "NOT_A_ROLE", acting_user=manager)


# -- role assignment: HR Payroll Manager <-> HR Payroll User ------------------


def test_payroll_manager_assigns_payroll_user_role_and_claims_them(db, org, rbac):
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    baseline = _make_user(db, "baseline@test.com", organization_id=org.id)
    db.commit()

    service = UserManagementService(db, org.id)
    service.assign_role(baseline, RoleName.HR_PAYROLL_USER, acting_user=payroll_manager)
    db.commit()

    assert RoleName.HR_PAYROLL_USER in baseline.role_names
    assert baseline.managed_by_id == payroll_manager.id


def test_payroll_manager_cannot_assign_payroll_manager_role(db, org, rbac):
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    baseline = _make_user(db, "baseline@test.com", organization_id=org.id)
    db.commit()

    with pytest.raises(ValidationError):
        UserManagementService(db, org.id).assign_role(
            baseline, RoleName.HR_PAYROLL_MANAGER, acting_user=payroll_manager
        )


def test_payroll_manager_cannot_claim_another_managers_user(db, org, rbac):
    payroll_manager_a = _make_user(
        db, "pm-a@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_manager_b = _make_user(
        db, "pm-b@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    user_a = _make_user(
        db, "user-a@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager_a.id,
    )
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).assign_role(
            user_a, RoleName.HR_PAYROLL_USER, acting_user=payroll_manager_b
        )


def test_clearing_payroll_users_role_clears_manager(db, org, rbac):
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_user = _make_user(
        db, "user@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager.id,
    )
    db.commit()

    service = UserManagementService(db, org.id)
    service.assign_role(payroll_user, None, acting_user=payroll_manager)
    db.commit()

    assert payroll_user.roles == []
    assert payroll_user.managed_by_id is None


# -- assignable_roles helper ---------------------------------------------------


def test_assignable_roles_for_hr_manager(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    db.commit()
    assert UserManagementService(db, org.id).assignable_roles(manager) == (
        RoleName.HR_PAYROLL_MANAGER,
    )


def test_assignable_roles_for_payroll_manager(db, org, rbac):
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    db.commit()
    assert UserManagementService(db, org.id).assignable_roles(payroll_manager) == (
        RoleName.HR_PAYROLL_USER,
    )


# -- permission overrides: HR Manager edits HR Payroll Managers ---------------


def test_hr_manager_grants_override_to_payroll_manager(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    db.commit()

    assert P.SYSTEM_ADMIN not in payroll_manager.permission_codes

    UserManagementService(db, org.id).set_override(
        payroll_manager, P.SYSTEM_ADMIN, True, reason="temp coverage", acting_user=manager
    )
    db.commit()

    assert P.SYSTEM_ADMIN in payroll_manager.permission_codes


def test_hr_manager_cannot_override_a_payroll_users_permissions(db, org, rbac):
    """That's delegated to the Payroll Manager who owns this user."""
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_user = _make_user(
        db, "user@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager.id,
    )
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).set_override(
            payroll_user, P.PAYRUN_VALIDATE, True, reason=None, acting_user=manager
        )


def test_clear_nonexistent_override_raises_not_found(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    db.commit()

    with pytest.raises(NotFoundError):
        UserManagementService(db, org.id).clear_override(
            payroll_manager, P.PAYRUN_VALIDATE, acting_user=manager
        )


def test_set_override_unknown_permission_code_rejected(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    db.commit()

    with pytest.raises(ValidationError):
        UserManagementService(db, org.id).set_override(
            payroll_manager, "not:a:real:code", True, reason=None, acting_user=manager
        )


def test_cannot_override_own_permissions(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).set_override(
            manager, P.PAYRUN_CREATE, False, reason=None, acting_user=manager
        )


def test_cannot_override_another_hr_managers_permissions(db, org, rbac):
    manager_a = _make_user(db, "a@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    manager_b = _make_user(db, "b@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).set_override(
            manager_b, P.PAYRUN_CREATE, False, reason=None, acting_user=manager_a
        )


def test_overriding_same_permission_twice_replaces_not_duplicates(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    db.commit()

    service = UserManagementService(db, org.id)
    service.set_override(payroll_manager, P.EMPLOYEE_READ, True, reason="first", acting_user=manager)
    db.commit()
    service.set_override(
        payroll_manager, P.EMPLOYEE_READ, False, reason="changed mind", acting_user=manager
    )
    db.commit()

    matching = [
        o for o in payroll_manager.permission_overrides if o.permission_code == P.EMPLOYEE_READ
    ]
    assert len(matching) == 1
    assert matching[0].granted is False
    assert P.EMPLOYEE_READ not in payroll_manager.permission_codes


# -- permission overrides: HR Payroll Manager edits their own Payroll Users --


def test_payroll_manager_overrides_their_own_users_permissions(db, org, rbac):
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_user = _make_user(
        db, "user@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager.id,
    )
    db.commit()

    assert P.PAYRUN_VALIDATE not in payroll_user.permission_codes

    UserManagementService(db, org.id).set_override(
        payroll_user, P.PAYRUN_VALIDATE, True, reason="temp coverage", acting_user=payroll_manager
    )
    db.commit()

    assert P.PAYRUN_VALIDATE in payroll_user.permission_codes


def test_payroll_manager_cannot_override_another_managers_user(db, org, rbac):
    payroll_manager_a = _make_user(
        db, "pm-a@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_manager_b = _make_user(
        db, "pm-b@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    user_b = _make_user(
        db, "user-b@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager_b.id,
    )
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).set_override(
            user_b, P.PAYRUN_VALIDATE, True, reason=None, acting_user=payroll_manager_a
        )


# -- account status --------------------------------------------------------


def test_hr_manager_deactivates_payroll_manager(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    db.commit()

    UserManagementService(db, org.id).set_active(payroll_manager, False, acting_user=manager)
    db.commit()

    assert payroll_manager.is_active is False


def test_hr_manager_cannot_deactivate_a_payroll_user_directly(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_user = _make_user(
        db, "user@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager.id,
    )
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).set_active(payroll_user, False, acting_user=manager)


def test_payroll_manager_deactivates_their_own_user(db, org, rbac):
    payroll_manager = _make_user(
        db, "pm@test.com", [rbac[RoleName.HR_PAYROLL_MANAGER]], organization_id=org.id
    )
    payroll_user = _make_user(
        db, "user@test.com", [rbac[RoleName.HR_PAYROLL_USER]],
        organization_id=org.id, managed_by_id=payroll_manager.id,
    )
    db.commit()

    UserManagementService(db, org.id).set_active(payroll_user, False, acting_user=payroll_manager)
    db.commit()

    assert payroll_user.is_active is False


def test_cannot_deactivate_self(db, org, rbac):
    manager = _make_user(db, "manager@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).set_active(manager, False, acting_user=manager)


def test_cannot_deactivate_hr_manager(db, org, rbac):
    manager_a = _make_user(db, "a@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    manager_b = _make_user(db, "b@test.com", [rbac[RoleName.HR_MANAGER]], organization_id=org.id)
    db.commit()

    with pytest.raises(PermissionDeniedError):
        UserManagementService(db, org.id).set_active(manager_b, False, acting_user=manager_a)
