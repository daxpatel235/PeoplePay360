"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Shield, UserCheck, CreditCard, User, Sparkles } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import { getRoleDashboardUrl, DEMO_USERS } from "@/lib/role-routing";

export default function LoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, login, loginError, role, roleCode } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace(getRoleDashboardUrl(roleCode || role));
    }
  }, [isLoading, isAuthenticated, role, roleCode, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    await login(email, password);
    setSubmitting(false);
  };

  const handleQuickLogin = async (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setSubmitting(true);
    await login(demoEmail, demoPass);
    setSubmitting(false);
  };

  const getIconForRole = (code: string) => {
    switch (code) {
      case "ADMIN":
        return <Shield className="h-4 w-4 text-purple-600 dark:text-purple-400" />;
      case "HR_MANAGER":
        return <UserCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />;
      case "HR_PAYROLL_MANAGER":
        return <CreditCard className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
      case "USER":
      default:
        return <User className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex justify-center">
          <Link href="/">
            <Logo size="lg" />
          </Link>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-pp-border-light bg-card p-6 shadow-sm"
        >
          <div className="mb-1 text-xl font-bold tracking-tight text-pp-text">Sign in</div>
          <p className="mb-4 text-sm text-pp-text-secondary">
            Sign in with your PeoplePay360 credentials to experience your role application.
          </p>

          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="email">Work Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@peoplepay360.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
              />
            </div>
          </div>

          {loginError && (
            <p className="mt-3 text-xs font-medium text-pp-error">{loginError}</p>
          )}

          <Button type="submit" className="mt-5 w-full bg-pp-primary text-white hover:bg-pp-primary-dark" disabled={submitting}>
            {submitting ? "Authenticating…" : "Sign In"}
          </Button>

          {/* Quick Demo Section */}
          <div className="mt-6 border-t border-pp-border-light pt-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-pp-text-muted">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                1-Click Role Switcher (Demo)
              </span>
              <span className="text-[11px] text-pp-text-muted">Password: Password123!</span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DEMO_USERS.map((u) => (
                <button
                  // Keyed by email, not roleCode: two accounts share the USER
                  // role, and a duplicate key makes React reuse the wrong node.
                  key={u.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleQuickLogin(u.email, u.password)}
                  className="flex flex-col items-start rounded-lg border border-pp-border-light p-2.5 text-left transition hover:border-pp-primary hover:bg-pp-surface-subtle"
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      {getIconForRole(u.roleCode)}
                      <span className="text-xs font-semibold text-pp-text">{u.roleLabel}</span>
                    </div>
                    <span className="text-[10px] text-pp-text-muted">Quick Login</span>
                  </div>
                  <span className="mt-1 text-[11px] text-pp-text-secondary truncate w-full">
                    {u.email}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </form>

        <p className="mt-4 text-center text-sm text-pp-text-secondary">
          New organization?{" "}
          <Link href="/signup" className="font-medium text-pp-primary hover:underline">
            Create one
          </Link>
        </p>
        <p className="mt-2 text-center text-xs text-pp-text-muted">
          PeoplePay360 Enterprise ERP · 4-Role Architecture
        </p>
      </div>
    </div>
  );
}
