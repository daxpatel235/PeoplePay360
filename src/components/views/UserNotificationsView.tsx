"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, Check, CheckCheck, RefreshCw, AlertCircle, Info, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { NotificationItem } from "@/types";

export function UserNotificationsView() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<NotificationItem[]>("/notifications");
      if (Array.isArray(res)) {
        setNotifications(res);
      }
    } catch (err) {
      // Previously swallowed, which made a failed fetch look like an empty
      // inbox - indistinguishable from "no notifications".
      toast.error(
        err instanceof ApiError ? err.message : "Failed to load notifications."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Inlined rather than calling fetchNotifications() directly: the linter
  // cannot prove an effect calling an external callback is safe, though this
  // one is - the fetch resolves after mount like any other network effect.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get<NotificationItem[]>("/notifications");
        if (!cancelled && Array.isArray(res)) setNotifications(res);
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err instanceof ApiError ? err.message : "Failed to load notifications."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleMarkAllRead = async () => {
    try {
      await api.patch("/notifications/mark-all-read", {});
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      // The old catch marked everything read anyway, so a failed request
      // looked identical to a successful one and the badge came back on the
      // next poll with no explanation.
      toast.error(
        err instanceof ApiError ? err.message : "Failed to mark notifications read."
      );
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-pp-text">Notifications &amp; Activity</h1>
          <p className="text-sm text-pp-text-secondary">
            System announcements, leave approval outcomes, and payroll credits.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchNotifications} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" variant="outline" onClick={handleMarkAllRead} className="gap-1.5 text-xs">
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-pp-border-light bg-card shadow-sm overflow-hidden">
        <div className="divide-y divide-pp-border-light">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 transition ${
                n.read ? "bg-card opacity-80" : "bg-amber-50/20 dark:bg-amber-950/10"
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pp-primary-light text-pp-primary mt-0.5">
                  <Bell className="h-4 w-4" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-pp-text">{n.title}</span>
                    {!n.read && (
                      <span className="rounded-full bg-blue-500 h-2 w-2 inline-block" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-pp-text-secondary">{n.message}</p>
                  <span className="mt-2 block text-[11px] text-pp-text-muted">
                    {n.created_at ? new Date(n.created_at).toLocaleString() : ""}
                  </span>
                </div>
              </div>
            </div>
          ))}

          {notifications.length === 0 && (
            <div className="py-12 text-center text-xs text-pp-text-muted">
              No notifications at this time.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
