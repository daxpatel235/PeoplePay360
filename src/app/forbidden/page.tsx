"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, ArrowLeft, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { getRoleDashboardUrl } from "@/lib/role-routing";

export default function ForbiddenPage() {
  const { user, role, roleCode } = useAuth();
  const dashboardUrl = getRoleDashboardUrl(roleCode || role);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
      <div className="mx-auto max-w-md rounded-2xl border border-pp-border-light bg-card p-8 shadow-sm">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-400">
          <ShieldAlert className="h-8 w-8" />
        </div>

        <div className="mb-1 text-2xl font-bold tracking-tight text-pp-text">
          403 - Access Denied
        </div>
        <p className="mb-4 text-sm text-pp-text-secondary">
          You do not have the required authority or role permissions to view this module.
        </p>

        {user && (
          <div className="mb-6 rounded-lg bg-pp-surface-subtle p-3 text-left text-xs text-pp-text-secondary">
            <div>
              <span className="font-semibold text-pp-text">Signed in as:</span> {user.name} ({user.email})
            </div>
            <div className="mt-1">
              <span className="font-semibold text-pp-text">Assigned Role:</span>{" "}
              <span className="inline-flex items-center rounded-full bg-pp-primary-light px-2 py-0.5 font-medium text-pp-primary">
                {user.role || "User"}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Link
            href={dashboardUrl}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-pp-border bg-background px-4 py-2 text-xs font-medium text-pp-text hover:bg-pp-surface-subtle"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to My Portal
          </Link>
          <Link
            href={dashboardUrl}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-pp-primary px-4 py-2 text-xs font-medium text-white hover:bg-pp-primary-dark"
          >
            <Home className="h-4 w-4" />
            Role Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
