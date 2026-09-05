"""HR Manager's and HR Payroll Manager's authority over other users: assign
roles, grant or revoke individual permissions, deactivate accounts.

Two separate tiers, cleanly split - not overlapping authority:
  - HR_MANAGER manages HR Payroll Managers only: assigns/clears that role,
    edits their permission overrides, activates/deactivates their
    accounts. HR Manager can still VIEW every HR Payroll User in the
    organization (read-only, grouped by manager - list_payroll_roster),
    but does not edit them directly; that's fully delegated below.
  - HR_PAYROLL_MANAGER manages only the HR Payroll Users assigned to them
    (User.managed_by_id) - assigns/clears the Payroll User role, edits
    their permission overrides, activates/deactivates their accounts.
    A Payroll Manager never sees another manager's team.

Every change here is enforced server-side on the very next request via
User.permission_codes, which reads role membership and overrides fresh each
time - nothing is cached client-side or in the JWT payload.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError, PermissionDeniedError, ValidationError
from app.core.permissions import (
    ALL_PERMISSIONS,
    ASSIGNABLE_ROLES_FOR_HR_MANAGER,
    PAYROLL_MANAGER_ASSIGNABLE_ROLES,
    PERMISSION_DESCRIPTIONS,
)
from app.core.tenancy import scoped
from app.models.auth import Role, User, UserPermissionOverride
from app.models.enums import RoleName


@dataclass
class EffectivePermission:
    code: str
    description: str
    from_role: bool
    override: bool | None  # None = no override, True = granted, False = revoked


class UserManagementService:
    def __init__(self, db: Session, organization_id: uuid.UUID) -> None:
        self.db = db
        self.organization_id = organization_id

    # -- authority helpers -----------------------------------------------------

    @staticmethod
    def _is_hr_manager(user: User) -> bool:
        return RoleName.HR_MANAGER in user.role_names

    @staticmethod
    def _is_payroll_manager(user: User) -> bool:
        return RoleName.HR_PAYROLL_MANAGER in user.role_names

    def _assert_can_manage(self, target: User, *, acting_user: User) -> None:
        """HR Manager may manage HR Payroll Managers; an HR Payroll Manager
        may manage only the HR Payroll Users assigned to them. Neither tier
        reaches into the other's - this is a strict split, not overlapping
        authority (HR Manager does not edit Payroll Users directly; see
        list_payroll_roster for its read-only view of that tier)."""
        if self._is_hr_manager(acting_user) and self._is_payroll_manager(target):
            return
        if self._is_payroll_manager(acting_user) and target.managed_by_id == acting_user.id:
            return
        raise PermissionDeniedError("You are not authorized to manage this user.")

    def assert_can_view(self, target: User, *, acting_user: User) -> None:
        """Same split as _assert_can_manage, for the read-only detail panel
        (GET .../permissions) - a Payroll Manager must not be able to view
        another manager's team's permission breakdown by guessing a user id."""
        self._assert_can_manage(target, acting_user=acting_user)

    # -- lookups -------------------------------------------------------------

    def get(self, user_id: uuid.UUID) -> User:
        user = self.db.get(User, user_id)
        if user is None or user.organization_id != self.organization_id:
            raise NotFoundError("User not found.")
        return user

    def list_manageable(
        self, *, acting_user: User, role: str | None = None, search: str | None = None
    ) -> list[User]:
        """The Roles & Access roster, scoped to what `acting_user` may manage.

        HR Manager sees every HR Payroll Manager in the organization (the
        top section of Roles & Access) - not Payroll Users, whose
        day-to-day permissions are delegated to their assigned manager.
        HR Payroll Manager sees only the HR Payroll Users assigned to them.
        Neither ever sees another organization's users, or HR Manager
        accounts.
        """
        stmt = scoped(select(User), User, self.organization_id).where(
            User.is_active.is_(True)
        )
        users = list(self.db.execute(stmt.order_by(User.full_name)).scalars().all())
        users = [u for u in users if RoleName.HR_MANAGER not in u.role_names]

        if self._is_hr_manager(acting_user):
            result = [u for u in users if RoleName.HR_PAYROLL_MANAGER in u.role_names]
        else:
            result = [u for u in users if u.managed_by_id == acting_user.id]

        if role:
            result = [u for u in result if role in u.role_names]
        if search:
            needle = search.lower()
            result = [
                u
                for u in result
                if needle in u.full_name.lower() or needle in u.email.lower()
            ]
        return result

    def list_payroll_roster(self) -> list[User]:
        """Every HR Payroll User in the organization, for the HR Manager's
        read/oversight section of Roles & Access - grouped by manager on
        the frontend via each user's managed_by/managed_by_id.

        HR Manager-only; a Payroll Manager uses list_manageable() instead,
        which is already scoped to their own team.
        """
        stmt = scoped(select(User), User, self.organization_id).where(
            User.is_active.is_(True)
        )
        users = list(self.db.execute(stmt.order_by(User.full_name)).scalars().all())
        return [u for u in users if RoleName.HR_PAYROLL_USER in u.role_names]

    def list_payroll_managers(self) -> list[User]:
        """Active HR Payroll Managers in the organization - the dropdown of
        choices when assigning who a new HR Payroll User reports to."""
        stmt = scoped(select(User), User, self.organization_id).where(
            User.is_active.is_(True)
        )
        users = list(self.db.execute(stmt.order_by(User.full_name)).scalars().all())
        return [u for u in users if RoleName.HR_PAYROLL_MANAGER in u.role_names]

    def assignable_roles(self, acting_user: User) -> tuple[str, ...]:
        """Roles `acting_user` may assign - see assign_role for the split."""
        if self._is_hr_manager(acting_user):
            return ASSIGNABLE_ROLES_FOR_HR_MANAGER
        if self._is_payroll_manager(acting_user):
            return PAYROLL_MANAGER_ASSIGNABLE_ROLES
        return ()

    def effective_permissions(self, user: User) -> list[EffectivePermission]:
        role_codes = user.role_permission_codes
        override_by_code = {o.permission_code: o.granted for o in user.permission_overrides}

        return [
            EffectivePermission(
                code=code,
                description=PERMISSION_DESCRIPTIONS.get(code, code),
                from_role=code in role_codes,
                override=override_by_code.get(code),
            )
            for code in sorted(ALL_PERMISSIONS)
        ]

    # -- role assignment -------------------------------------------------------

    def assign_role(self, user: User, role_name: str | None, *, acting_user: User) -> User:
        """Sets the user's single role, or clears it entirely.

        role_name=None leaves the user with no assignable role at all - just
        an Employee record with the self-service baseline (view own
        profile/payslips/attendance, request own time off). There is no
        EMPLOYEE role to assign; "just an employee" is the absence of one.

        A strict, non-overlapping split by acting_user's own role:
          - HR_MANAGER may only assign/clear HR_PAYROLL_MANAGER. It never
            assigns HR_PAYROLL_USER directly - that tier is fully delegated
            to each Payroll Manager (see list_payroll_roster for HR
            Manager's read-only view of it).
          - HR_PAYROLL_MANAGER may only assign/clear HR_PAYROLL_USER, and
            only for a user not already claimed by a different manager;
            assigning it here also sets managed_by_id to themselves.
        Clearing the role (role_name=None) also clears managed_by_id - it
        is meaningful only for the Payroll User tier.
        """
        if user.id == acting_user.id:
            raise PermissionDeniedError("You cannot change your own role.")
        if RoleName.HR_MANAGER in user.role_names:
            raise PermissionDeniedError(
                "HR Manager's role cannot be changed from this screen."
            )

        if self._is_hr_manager(acting_user):
            allowed_roles = ASSIGNABLE_ROLES_FOR_HR_MANAGER
        elif self._is_payroll_manager(acting_user):
            allowed_roles = PAYROLL_MANAGER_ASSIGNABLE_ROLES
            if user.managed_by_id not in (None, acting_user.id):
                raise PermissionDeniedError("You are not authorized to manage this user.")
        else:
            raise PermissionDeniedError("You are not authorized to assign roles.")

        if role_name is not None and role_name not in allowed_roles:
            raise ValidationError(
                f"'{role_name}' cannot be assigned this way.",
                details={"assignable_roles": list(allowed_roles)},
            )

        if role_name is None:
            user.roles = []
            user.managed_by_id = None
            self.db.flush()
            return user

        role = self.db.execute(select(Role).where(Role.name == role_name)).scalars().first()
        if role is None:
            raise NotFoundError(f"Role '{role_name}' does not exist.")

        user.managed_by_id = acting_user.id if role_name == RoleName.HR_PAYROLL_USER else None
        user.roles = [role]
        self.db.flush()
        return user

    # -- per-user permission overrides -----------------------------------------

    def set_override(
        self,
        user: User,
        permission_code: str,
        granted: bool,
        *,
        reason: str | None,
        acting_user: User,
    ) -> User:
        if permission_code not in ALL_PERMISSIONS:
            raise ValidationError(f"Unknown permission code '{permission_code}'.")
        if user.id == acting_user.id:
            raise PermissionDeniedError("You cannot change your own permissions.")
        if RoleName.HR_MANAGER in user.role_names:
            raise PermissionDeniedError(
                "HR Manager's permissions cannot be overridden from this screen."
            )
        self._assert_can_manage(user, acting_user=acting_user)

        existing = next(
            (o for o in user.permission_overrides if o.permission_code == permission_code),
            None,
        )
        if existing is not None:
            existing.granted = granted
            existing.reason = reason
            existing.set_by = acting_user.id
        else:
            user.permission_overrides.append(
                UserPermissionOverride(
                    user_id=user.id,
                    permission_code=permission_code,
                    granted=granted,
                    reason=reason,
                    set_by=acting_user.id,
                )
            )
        self.db.flush()
        return user

    def clear_override(self, user: User, permission_code: str, *, acting_user: User) -> User:
        """Removes an override so the permission reverts to the role default."""
        if user.id == acting_user.id:
            raise PermissionDeniedError("You cannot change your own permissions.")
        self._assert_can_manage(user, acting_user=acting_user)

        existing = next(
            (o for o in user.permission_overrides if o.permission_code == permission_code),
            None,
        )
        if existing is None:
            raise NotFoundError("No override exists for this permission.")
        # Remove from the in-memory collection (not just db.delete()) so a
        # caller reading user.permission_overrides/permission_codes right
        # after this call sees the change without needing a fresh load.
        user.permission_overrides.remove(existing)
        self.db.delete(existing)
        self.db.flush()
        return user

    # -- account status --------------------------------------------------------

    def set_active(self, user: User, is_active: bool, *, acting_user: User) -> User:
        if user.id == acting_user.id:
            raise PermissionDeniedError("You cannot deactivate your own account.")
        if RoleName.HR_MANAGER in user.role_names:
            raise PermissionDeniedError("HR Manager accounts cannot be deactivated here.")
        self._assert_can_manage(user, acting_user=acting_user)

        user.is_active = is_active
        self.db.flush()
        return user
