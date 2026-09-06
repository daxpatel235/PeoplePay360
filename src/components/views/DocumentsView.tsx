"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  FileText,
  FileCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Download,
  Upload,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { UploadDocumentModal } from "./UploadDocumentModal";
import { EmployeeDocumentItem } from "@/types";

export function DocumentsView({ userOnly = false }: { userOnly?: boolean }) {
  const { user, role, roleCode } = useAuth();
  const [documents, setDocuments] = useState<EmployeeDocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<EmployeeDocumentItem[]>("/documents");
      if (Array.isArray(res)) {
        setDocuments(res);
      }
    } catch (err) {
      // Previously swallowed, which made an auth or network failure look like
      // an empty document list.
      toast.error(
        err instanceof ApiError ? err.message : "Failed to load documents."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Inlined rather than calling fetchDocs() directly: the linter cannot prove
  // an effect that calls an external callback is safe, though this one is -
  // the fetch resolves after mount like any other network effect.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get<EmployeeDocumentItem[]>("/documents");
        if (!cancelled && Array.isArray(res)) setDocuments(res);
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err instanceof ApiError ? err.message : "Failed to load documents."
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

  const handleVerify = async (docId: string, verified: boolean) => {
    try {
      await api.patch(`/documents/${docId}`, {
        status: verified ? "VERIFIED" : "REJECTED",
      });
      setDocuments((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, status: verified ? "VERIFIED" : "REJECTED" } : d))
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to update document status."
      );
    }
  };

  /**
   * Downloads through the authenticated endpoint rather than linking at
   * `file_url`: that value is a storage key, and the file is deliberately not
   * served from any public path - it is an ID proof or a signed contract, so
   * every read goes back through the server's ownership check.
   */
  const handleDownload = async (doc: EmployeeDocumentItem) => {
    setDownloadingId(doc.id);
    try {
      await api.download(`/documents/${doc.id}/file`, doc.document_name);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to download the document."
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const isManagerOrAdmin = roleCode === "ADMIN" || roleCode === "HR_MANAGER" || role === "Admin" || role === "HR Manager";

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-pp-text">
            {userOnly ? "My Uploaded Documents" : "Employee Documents Repository"}
          </h1>
          <p className="text-sm text-pp-text-secondary">
            {userOnly
              ? "Access, view, and download your government IDs, contracts, and educational credentials."
              : "Verify government identities, appointment letters, and compliance documentation."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchDocs} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setUploadOpen(true)}
            className="gap-1.5 text-xs bg-pp-primary text-white hover:bg-pp-primary-dark"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Document
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-pp-border-light bg-card shadow-sm overflow-hidden">
        <div className="p-4 border-b border-pp-border-light flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-pp-text-muted">
            Stored Documents ({documents.length})
          </span>
          <span className="text-xs text-pp-text-secondary">
            Compliant with ISO 27001 data residency
          </span>
        </div>

        <div className="divide-y divide-pp-border-light">
          {documents.map((doc) => (
            <div key={doc.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
                  <FileText className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-pp-text">{doc.document_name}</div>
                  <div className="text-xs text-pp-text-muted">
                    Type: {doc.document_type} · Employee: {doc.employee_name || "Employee"} · Uploaded:{" "}
                    {doc.created_at
                      ? new Date(doc.created_at).toLocaleDateString()
                      : "-"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`rounded px-2 py-0.5 text-xs font-semibold ${
                    doc.status === "VERIFIED"
                      ? "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-300"
                      : doc.status === "REJECTED"
                      ? "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300"
                      : "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                  }`}
                >
                  {doc.status}
                </span>

                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  // Rows created before file storage existed carry a
                  // placeholder path with nothing behind it; offering the
                  // button there would only ever 404.
                  disabled={!doc.has_file || downloadingId === doc.id}
                  title={
                    doc.has_file
                      ? undefined
                      : "No file was stored for this record"
                  }
                  onClick={() => void handleDownload(doc)}
                >
                  <Download className="h-3.5 w-3.5" />
                  {downloadingId === doc.id ? "..." : "Download"}
                </Button>

                {isManagerOrAdmin && doc.status === "PENDING_VERIFICATION" && (
                  <>
                    <Button
                      size="sm"
                      onClick={() => handleVerify(doc.id, true)}
                      className="h-8 gap-1 bg-green-600 text-white hover:bg-green-700 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verify
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleVerify(doc.id, false)}
                      className="h-8 gap-1 text-red-600 hover:bg-red-50 text-xs"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}

          {documents.length === 0 && !loading && (
            <div className="py-12 text-center text-xs text-pp-text-muted">
              No employee documents stored. Click &quot;Upload Document&quot; to add records.
            </div>
          )}
        </div>
      </div>

      <UploadDocumentModal
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={fetchDocs}
      />
    </div>
  );
}
