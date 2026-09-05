"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Mail, MailOpen, Inbox as InboxIcon } from "lucide-react";
import { PageShell, PageHeader } from "@/components/erp";
import { cn } from "@/lib/utils";
import { api, ApiError } from "@/lib/api";
import { toast } from "sonner";

interface MailRead {
  id: string;
  sender_name: string;
  category: string;
  subject: string;
  body: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  read_at: string | null;
  created_at: string;
}

function timeAgo(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function MyMailView() {
  const [mail, setMail] = useState<MailRead[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<MailRead[]>("/me/mail");
      setMail(data);
      if (data.length > 0 && !selectedId) setSelectedId(data[0].id);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load your inbox.");
    } finally {
      setLoading(false);
    }
    // selectedId intentionally excluded - only used to seed the initial selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  const openMail = async (item: MailRead) => {
    setSelectedId(item.id);
    if (item.read_at) return;
    try {
      const updated = await api.post<MailRead>(`/me/mail/${item.id}/read`);
      setMail((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch {
      // Non-fatal: the item just stays marked unread until the next load.
    }
  };

  const selected = mail.find((m) => m.id === selectedId) ?? null;
  const unreadCount = mail.filter((m) => !m.read_at).length;

  return (
    <PageShell>
      <PageHeader
        title="Inbox"
        description={
          unreadCount > 0
            ? `${unreadCount} unread message${unreadCount === 1 ? "" : "s"}`
            : "You're all caught up."
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
        <div className="divide-y divide-pp-border-light overflow-hidden rounded-lg border border-pp-border-light bg-card">
          {loading && (
            <p className="p-4 t-secondary text-pp-text-secondary">Loading…</p>
          )}
          {!loading && mail.length === 0 && (
            <div className="flex flex-col items-center gap-2 p-8 text-center">
              <InboxIcon className="h-8 w-8 text-pp-text-muted" />
              <p className="t-secondary text-pp-text-muted">No messages yet.</p>
            </div>
          )}
          {mail.map((item) => (
            <button
              key={item.id}
              onClick={() => openMail(item)}
              className={cn(
                "flex w-full items-start gap-2.5 p-3 text-left transition-colors hover:bg-surface-container-low",
                selectedId === item.id && "bg-pp-primary-light"
              )}
            >
              <span className="mt-0.5 shrink-0 text-pp-text-muted">
                {item.read_at ? <MailOpen className="h-4 w-4" /> : <Mail className="h-4 w-4 text-pp-primary" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "truncate t-secondary",
                      !item.read_at ? "font-semibold text-pp-text" : "text-pp-text-secondary"
                    )}
                  >
                    {item.subject}
                  </span>
                </div>
                <div className="truncate t-meta text-pp-text-muted">
                  {item.sender_name} · {timeAgo(item.created_at)}
                </div>
              </div>
              {!item.read_at && (
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-pp-primary" />
              )}
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-pp-border-light bg-card p-6">
          {!selected ? (
            <div className="flex h-full items-center justify-center t-secondary text-pp-text-muted">
              Select a message to read it.
            </div>
          ) : (
            <div>
              <h2 className="t-section-title text-pp-text">{selected.subject}</h2>
              <div className="mt-2 flex items-center gap-2 border-b border-pp-border-light pb-3 t-secondary text-pp-text-secondary">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pp-primary-light text-[12px] font-semibold text-pp-primary">
                  {selected.sender_name
                    .split(" ")
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join("")}
                </div>
                <div className="min-w-0">
                  <div className="font-medium text-pp-text">{selected.sender_name}</div>
                  <div className="t-meta text-pp-text-muted">
                    {new Date(selected.created_at).toLocaleString("en-GB")}
                  </div>
                </div>
              </div>
              <p className="mt-4 whitespace-pre-line t-body leading-relaxed text-pp-text">
                {selected.body}
              </p>
            </div>
          )}
        </div>
      </div>
    </PageShell>
  );
}
