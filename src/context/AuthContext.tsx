"use client";

import React, { createContext, useCallback, useContext, useMemo } from "react";
import { AuthUser, Role } from "@/types";
import { DEMO_ACCOUNTS } from "@/data/mock-data";
import { Permission, permissionsForRole } from "@/lib/permissions";
import { useLocalStorage } from "@/hooks/useLocalStorage";

interface AuthContextValue {
  user: AuthUser | null;
  role: Role | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (userId: string) => void;
  logout: () => void;
  switchRole: (role: Role) => void;
  can: (permission: Permission) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STORAGE_KEY = "peoplepay360.session";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { value: user, setValue: setUser, remove, hydrated } = useLocalStorage<AuthUser | null>(
    STORAGE_KEY,
    null
  );

  const login = useCallback(
    (userId: string) => {
      const account = DEMO_ACCOUNTS.find((a) => a.id === userId) ?? DEMO_ACCOUNTS[0];
      const { email: _email, ...authUser } = account;
      void _email;
      setUser(authUser);
    },
    [setUser]
  );

  const logout = useCallback(() => {
    remove();
  }, [remove]);

  const switchRole = useCallback(
    (role: Role) => {
      const account = DEMO_ACCOUNTS.find((a) => a.role === role);
      if (!account) return;
      const { email: _email, ...authUser } = account;
      void _email;
      setUser(authUser);
    },
    [setUser]
  );

  const permissionSet = useMemo(
    () => (user ? permissionsForRole(user.role) : new Set<Permission>()),
    [user]
  );

  const can = useCallback((permission: Permission) => permissionSet.has(permission), [permissionSet]);

  const contextValue: AuthContextValue = {
    user,
    role: user?.role ?? null,
    isLoading: !hydrated,
    isAuthenticated: !!user,
    login,
    logout,
    switchRole,
    can,
  };

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
