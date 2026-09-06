"use client";

import React, { useEffect, useState } from "react";
import {
  FileSpreadsheet,
  Search,
  RefreshCw,
  Shield,
  Filter,
  Calendar,
  User,
} from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AuditLogRecord {
  id: string;
  actor_id?: string;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string;
  ip_address?: string;
  created_at: string;
  metadata_json?: any;
}

export function AuditLogsView() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const fetchLogs = async () => {
    setLoading(true);
    try {
      // /audit-logs is paginated: the envelope's `data` is
      // { items, total, page, page_size, total_pages }, not a bare array.
      // Accept both so the page renders whichever shape the API returns.
      const res = await api.get<AuditLogRecord[] | { items: AuditLogRecord[] }>(
        "/audit-logs"
      );
      setLogs(Array.isArray(res) ? res : res?.items ?? []);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const filtered = logs.filter((l) => {
    const term = search.toLowerCase();
    return (
      l.action?.toLowerCase().includes(term) ||
      l.actor_email?.toLowerCase().includes(term) ||
      l.entity_type?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-pp-text">Security &amp; Audit Logs</h1>
          <p className="text-sm text-pp-text-secondary">
            Immutable system event log tracking role changes, permission grants, and financial executions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchLogs} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by action, email, or entity…"
            className="pl-8 text-xs h-8"
          />
        </div>
      </div>

      <div className="rounded-xl border border-pp-border-light bg-card shadow-sm overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-pp-border-light bg-pp-surface-subtle text-[11px] uppercase tracking-wider text-pp-text-muted">
            <tr>
              <th className="p-3.5">Timestamp</th>
              <th className="p-3.5">Action</th>
              <th className="p-3.5">Entity Type</th>
              <th className="p-3.5">Actor</th>
              <th className="p-3.5">IP Address</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-pp-border-light">
            {filtered.map((log) => (
              <tr key={log.id} className="hover:bg-pp-surface-subtle/50 transition">
                <td className="p-3.5 text-pp-text-muted whitespace-nowrap">
                  {new Date(log.created_at).toLocaleString()}
                </td>
                <td className="p-3.5 font-semibold text-pp-text">
                  <span className="rounded bg-pp-primary-light px-2 py-0.5 text-[11px] font-medium text-pp-primary">
                    {log.action}
                  </span>
                </td>
                <td className="p-3.5 text-pp-text-secondary">{log.entity_type}</td>
                <td className="p-3.5 text-pp-text font-medium">{log.actor_email}</td>
                <td className="p-3.5 text-pp-text-muted font-mono text-[11px]">
                  {log.ip_address || "127.0.0.1"}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-pp-text-muted">
                  No audit log entries found matching criteria.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
