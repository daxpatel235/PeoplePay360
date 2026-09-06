"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AuthUser, Role, RoleCode, ROLE_NAME_TO_LABEL } from "@/types";
import { Permission, hasPermission } from "@/lib/permissions";
import {
  api,
  ApiError,
  getToken,
  setToken,
  migrateLegacyToken,
  AUTH_EXPIRED_EVENT,
} from "@/lib/api";

interface BackendRole {
  id: string;
  name: string;
  description: string | null;
}

interface BackendUser {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  roles: BackendRole[];
  permissions: string[];
  employee_id: string | null;
  organization_id: string;
  organization_name: string;
}

function toAuthUser(u: BackendUser): AuthUser {
  const rawRole = u.roles[0]?.name ?? null;
  const roleCode: RoleCode | null =
    rawRole === "HR_PAYROLL_USER"
      ? "USER"
      : (rawRole as RoleCode | null);
  return {
    id: u.id,
    name: u.full_name,
    email: u.email,
    role: rawRole ? (ROLE_NAME_TO_LABEL[rawRole] as Role) ?? "User" : "User",
    roleCode: roleCode ?? "USER",
    avatar: `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(u.full_name)}`,
    title: rawRole ? ROLE_NAME_TO_LABEL[rawRole] ?? "Employee" : "Employee",
    permissions: u.permissions,
    employeeId: u.employee_id,
    organizationId: u.organization_id,
    organizationName: u.organization_name,
  };
}

interface AuthContextValue {
  user: AuthUser | null;
  role: Role | null;
  roleCode: RoleCode | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  loginError: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (
    organizationName: string,
    fullName: string,
    email: string,
    password: string
  ) => Promise<boolean>;
  registerError: string | null;
  logout: () => void;
  /** Re-fetches /auth/me - call after a role/permission change takes effect. */
  refresh: () => Promise<void>;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);

  const loadCurrentUser = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const me = await api.get<BackendUser>("/auth/me");
      setUser(toAuthUser(me));
    } catch {
      // Token missing/expired/invalid - clear it so the app returns to login.
      setToken(null);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch the session on mount. Deliberately not `loadCurrentUser()` here:
  // an effect calling an external useCallback that sets state can't be
  // proven safe by static analysis (react-hooks/set-state-in-effect) even
  // though this one is - the fetch resolves after mount, same as any other
  // network effect. Inlining it keeps the linter's trace local to this effect.
  useEffect(() => {
    let cancelled = false;
    // Runs before the first getToken() so a session carried over from the
    // old localStorage-based build is adopted by this tab instead of being
    // silently dropped at the login screen.
    migrateLegacyToken();
    (async () => {
      const token = getToken();
      if (!token) {
        if (!cancelled) setIsLoading(false);
        return;
      }
      try {
        const me = await api.get<BackendUser>("/auth/me");
        if (!cancelled) setUser(toAuthUser(me));
      } catch {
        if (!cancelled) {
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The API client clears the token and fires this when any authenticated
  // request comes back 401 mid-session. Mirror that into React state so the
  // app actually returns to login instead of sitting on a page whose every
  // request now fails.
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setLoginError(null);
    try {
      const result = await api.post<{
        token: { access_token: string };
        user: BackendUser;
      }>("/auth/login", { email, password }, { anonymous: true });
      setToken(result.token.access_token);
      setUser(toAuthUser(result.user));
      return true;
    } catch (err) {
      setLoginError(
        err instanceof ApiError ? err.message : "Unable to sign in. Please try again."
      );
      return false;
    }
  }, []);

  const register = useCallback(
    async (organizationName: string, fullName: string, email: string, password: string) => {
      setRegisterError(null);
      try {
        const result = await api.post<{
          token: { access_token: string };
          user: BackendUser;
        }>(
          "/auth/register",
          {
            organization_name: organizationName,
            full_name: fullName,
            email,
            password,
          },
          { anonymous: true }
        );
        setToken(result.token.access_token);
        setUser(toAuthUser(result.user));
        return true;
      } catch (err) {
        setRegisterError(
          err instanceof ApiError ? err.message : "Unable to create your organization. Please try again."
        );
        return false;
      }
    },
    []
  );

  const logout = useCallback(() => {
    // Best-effort audit ping; token is discarded client-side regardless.
    api.post("/auth/logout").catch(() => {});
    setToken(null);
    setUser(null);
  }, []);

  const permissionSet = useMemo(() => user?.permissions ?? [], [user]);

  const can = useCallback(
    (permission: Permission) => hasPermission(permissionSet, permission),
    [permissionSet]
  );

  const contextValue: AuthContextValue = {
    user,
    role: user?.role ?? null,
    roleCode: user?.roleCode ?? null,
    isLoading,
    isAuthenticated: !!user,
    loginError,
    login,
    register,
    registerError,
    logout,
    refresh: loadCurrentUser,
    can,
  };

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
