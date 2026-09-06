"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";

export default function SignupPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, register, registerError } = useAuth();
  const [organizationName, setOrganizationName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && isAuthenticated) router.replace("/dashboard");
  }, [isLoading, isAuthenticated, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const ok = await register(organizationName, fullName, email, password);
    setSubmitting(false);
    if (ok) router.push("/dashboard");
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
          <div className="mb-1 t-section-title text-pp-text">Create your organization</div>
          <p className="mb-4 t-secondary text-pp-text-secondary">
            This creates your company&apos;s workspace and signs you in as its
            Admin — unlimited access, and the only role that can appoint your
            HR Manager and HR Payroll Manager.
          </p>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="organizationName">Organization name</Label>
              <Input
                id="organizationName"
                type="text"
                autoComplete="organization"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                required
                placeholder="Acme Manufacturing Pvt. Ltd."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fullName">Your full name</Label>
              <Input
                id="fullName"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                placeholder="Sunita Sharma"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Work email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@yourcompany.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="At least 8 characters"
              />
            </div>
          </div>

          {registerError && (
            <p className="mt-3 t-secondary text-pp-error">{registerError}</p>
          )}

          <Button type="submit" className="mt-5 w-full" disabled={submitting}>
            {submitting ? "Creating organization…" : "Create organization"}
          </Button>
        </form>

        <p className="mt-4 text-center t-secondary text-pp-text-secondary">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-pp-primary hover:underline">
            Sign in
          </Link>
        </p>
        <p className="mt-2 text-center t-meta text-pp-text-muted">
          PeoplePay360 · HR &amp; Payroll Management
        </p>
      </div>
    </div>
  );
}
