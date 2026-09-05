"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import { homePathForRole } from "@/lib/nav-config";

export default function LoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, login, loginError, can, role } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Role-aware landing: react to isAuthenticated flipping true rather than
  // redirecting straight from handleSubmit, since `can`/`role` here would
  // otherwise still close over the pre-login (logged-out) permission set.
  useEffect(() => {
    if (!isLoading && isAuthenticated) router.replace(homePathForRole(can, role));
  }, [isLoading, isAuthenticated, can, role, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    await login(email, password);
    setSubmitting(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Link href="/">
            <Logo size="lg" />
          </Link>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-lg border border-pp-border-light bg-card p-6"
        >
          <div className="mb-1 t-section-title text-pp-text">Sign in</div>
          <p className="mb-4 t-secondary text-pp-text-secondary">
            Sign in with your PeoplePay360 account.
          </p>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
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
            <p className="mt-3 t-secondary text-pp-error">{loginError}</p>
          )}

          <Button type="submit" className="mt-5 w-full" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <p className="mt-4 text-center t-secondary text-pp-text-secondary">
          New organization?{" "}
          <Link href="/signup" className="font-medium text-pp-primary hover:underline">
            Create one
          </Link>
        </p>
        <p className="mt-2 text-center t-meta text-pp-text-muted">
          PeoplePay360 · HR &amp; Payroll Management
        </p>
      </div>
    </div>
  );
}
