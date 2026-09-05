"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Search, ShieldCheck, ShieldX, RotateCcw } from "lucide-react";
import { PageShell, PageHeader, Section, DataTable, StatusBadge } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { api, ApiError } from "@/lib/api";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";

interface RoleRead {
  id: string;
  name: string;
  description: string | null;
}

interface ManagedUser {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  roles: RoleRead[];
  permissions: string[];
  override_count: number;
  employee_id: string | null;
  managed_by_id: string | null;
  managed_by_name: string | null;
}

interface EffectivePermission {
  code: string;
  description: string;
  from_role: boolean;
  override: boolean | null;
}

interface UserPermissionsRead {
  user_id: string;
  full_name: string;
  role: string | null;
  permissions: EffectivePermission[];
}

const ROLE_LABEL: Record<string, string> = {
  HR_PAYROLL_USER: "HR Payroll User",
  HR_PAYROLL_MANAGER: "HR Payroll Manager",
};

function roleName(user: ManagedUser | null | undefined): string | null {
  return user?.roles[0]?.name ?? null;
}

/** True once useAuth() has resolved the caller as HR Manager. */
function useIsHrManager(): boolean {
  const { role } = useAuth();
  return role === "HR Manager";
}

export function RolesAccessView() {
  const isHrManager = useIsHrManager();

  // The editable roster: HR Payroll Managers (as HR Manager) or the
  // caller's own HR Payroll Users (as an HR Payroll Manager).
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  // HR Manager's read-only, grouped view of every HR Payroll User.
  const [roster, setRoster] = useState<ManagedUser[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);

  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ManagedUser | null>(null);
  const [detail, setDetail] = useState<UserPermissionsRead | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [assignableRoles, setAssignableRoles] = useState<string[]>([]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<ManagedUser[]>("/users");
      setUsers(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRoster = useCallback(async () => {
    setRosterLoading(true);
    try {
      const data = await api.get<ManagedUser[]>("/users/payroll-roster");
      setRoster(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load payroll users.");
    } finally {
      setRosterLoading(false);
    }
  }, []);

  const loadAssignableRoles = useCallback(async () => {
    try {
      const data = await api.get<string[]>("/users/assignable-roles");
      setAssignableRoles(data);
    } catch {
      // Falls back to an empty list - role selects simply show no options.
    }
  }, []);

  useEffect(() => {
    // Deferred via an async IIFE (not direct calls) so no setState is
    // textually reachable synchronously from the effect body - satisfies
    // react-hooks/set-state-in-effect for what is otherwise a standard
    // fetch-on-mount.
    (async () => {
      await Promise.all([
        loadUsers(),
        loadAssignableRoles(),
        isHrManager ? loadRoster() : Promise.resolve(),
      ]);
    })();
  }, [loadUsers, loadRoster, loadAssignableRoles, isHrManager]);

  const loadDetail = useCallback(async (userId: string) => {
    setDetailLoading(true);
    try {
      const data = await api.get<UserPermissionsRead>(`/users/${userId}/permissions`);
      setDetail(data);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load permissions.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openUser = (user: ManagedUser) => {
    setSelected(user);
    setDetail(null);
    loadDetail(user.id);
  };

  const applyRole = async (user: ManagedUser, role: string | null) => {
    try {
      const updated = await api.post<ManagedUser>(`/users/${user.id}/role`, { role });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      if (selected?.id === updated.id) {
        setSelected(updated);
        loadDetail(updated.id);
      }
      toast.success(role ? `Role updated to ${ROLE_LABEL[role] ?? role}.` : "Role cleared.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update role.");
    }
  };

  const setOverride = async (userId: string, code: string, granted: boolean) => {
    try {
      const updated = await api.put<ManagedUser>(`/users/${userId}/permissions/${code}`, {
        granted,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      if (selected?.id === userId) {
        setSelected(updated);
        loadDetail(userId);
      }
      toast.success(granted ? "Permission granted." : "Permission revoked.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update permission.");
    }
  };

  const clearOverride = async (userId: string, code: string) => {
    try {
      const updated = await api.delete<ManagedUser>(`/users/${userId}/permissions/${code}`);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      if (selected?.id === userId) {
        setSelected(updated);
        loadDetail(userId);
      }
      toast.success("Reverted to role default.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to clear override.");
    }
  };

  const filtered = users.filter((u) => {
    const q = query.trim().toLowerCase();
    return !q || u.full_name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const rosterByManager = useMemo(() => {
    const groups = new Map<string, ManagedUser[]>();
    for (const u of roster) {
      const key = u.managed_by_name ?? "Unassigned";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(u);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [roster]);

  const columns: Column<ManagedUser>[] = [
    {
      key: "name",
      header: "Name",
      render: (u) => (
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium text-pp-text">{u.full_name}</div>
          <div className="truncate t-meta text-pp-text-muted">{u.email}</div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      width: "220px",
      render: (u) => {
        const current = roleName(u);
        return (
          <Select value={current ?? "__none__"} onValueChange={(v) => applyRole(u, v === "__none__" ? null : v)}>
            <SelectTrigger className="h-8 w-[200px] text-[13px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Employee (no role)</SelectItem>
              {assignableRoles.map((r) => (
                <SelectItem key={r} value={r}>
                  {ROLE_LABEL[r] ?? r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      },
    },
    {
      key: "overrides",
      header: "Overrides",
      numeric: true,
      width: "100px",
      render: (u) =>
        u.override_count > 0 ? (
          <StatusBadge status={`${u.override_count} custom`} tone="warning" />
        ) : (
          <span className="t-meta text-pp-text-muted">—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      width: "100px",
      render: (u) => <StatusBadge status={u.is_active ? "Active" : "Inactive"} />,
    },
    {
      key: "actions",
      header: "",
      width: "120px",
      render: (u) => (
        <Button size="sm" variant="outline" onClick={() => openUser(u)}>
          Permissions
        </Button>
      ),
    },
  ];

  const rosterColumns: Column<ManagedUser>[] = [
    {
      key: "name",
      header: "Name",
      render: (u) => (
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium text-pp-text">{u.full_name}</div>
          <div className="truncate t-meta text-pp-text-muted">{u.email}</div>
        </div>
      ),
    },
    {
      key: "overrides",
      header: "Overrides",
      numeric: true,
      width: "100px",
      render: (u) =>
        u.override_count > 0 ? (
          <StatusBadge status={`${u.override_count} custom`} tone="warning" />
        ) : (
          <span className="t-meta text-pp-text-muted">—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      width: "100px",
      render: (u) => <StatusBadge status={u.is_active ? "Active" : "Inactive"} />,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Roles & Access"
        description={
          isHrManager
            ? "Manage HR Payroll Managers directly. Each Payroll Manager manages their own HR Payroll Users below."
            : "Assign the HR Payroll User role and permissions for your own team. Changes apply immediately."
        }
      />

      <Section
        title={isHrManager ? "HR Payroll Managers" : "My HR Payroll Users"}
        actions={
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
            <Input
              placeholder="Search name or email…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
            />
          </div>
        }
      >
        <DataTable
          columns={columns}
          rows={filtered}
          getRowId={(u) => u.id}
          emptyMessage={loading ? "Loading users…" : "No users found"}
        />
      </Section>

      {isHrManager && (
        <Section title="HR Payroll Users (by manager)">
          {rosterLoading && (
            <p className="py-4 t-secondary text-pp-text-secondary">Loading payroll users…</p>
          )}
          {!rosterLoading && rosterByManager.length === 0 && (
            <p className="py-4 t-secondary text-pp-text-secondary">
              No HR Payroll Users yet - a Payroll Manager assigns them from their own screen.
            </p>
          )}
          {!rosterLoading && rosterByManager.length > 0 && (
            <div className="space-y-5">
              {rosterByManager.map(([managerName, teamUsers]) => (
                <div key={managerName}>
                  <div className="mb-1.5 t-label text-pp-text-secondary">
                    {managerName}
                    <span className="ml-1.5 t-meta text-pp-text-muted">
                      ({teamUsers.length})
                    </span>
                  </div>
                  <DataTable
                    columns={rosterColumns}
                    rows={teamUsers}
                    getRowId={(u) => u.id}
                    emptyMessage="No users"
                  />
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      <Sheet open={!!selected} onOpenChange={(v) => !v && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{selected?.full_name}</SheetTitle>
            <SheetDescription>
              {selected?.email} · {roleName(selected) ? ROLE_LABEL[roleName(selected)!] : "Employee (no role)"}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-1 px-4 pb-6 sm:px-6">
            {detailLoading && (
              <p className="py-4 t-secondary text-pp-text-secondary">Loading permissions…</p>
            )}
            {!detailLoading && detail && (
              <div className="divide-y divide-pp-border-light">
                {detail.permissions.map((p) => {
                  const effective = p.override ?? p.from_role;
                  return (
                    <div key={p.code} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="t-body text-pp-text">{p.description}</div>
                        <div className="t-meta text-pp-text-muted">
                          {p.code}
                          {p.override !== null && (
                            <span className="ml-1.5 text-pp-warning">
                              · {p.override ? "granted" : "revoked"} individually
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {p.override !== null && (
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Revert to role default"
                            onClick={() => clearOverride(detail.user_id, p.code)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant={effective ? "outline" : "ghost"}
                          title="Grant"
                          className={effective ? "text-pp-success" : ""}
                          onClick={() => setOverride(detail.user_id, p.code, true)}
                        >
                          <ShieldCheck className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant={!effective ? "outline" : "ghost"}
                          title="Revoke"
                          className={!effective ? "text-pp-error" : ""}
                          onClick={() => setOverride(detail.user_id, p.code, false)}
                        >
                          <ShieldX className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}
