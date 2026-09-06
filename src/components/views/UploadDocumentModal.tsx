"use client";

import React, { useCallback, useRef, useState } from "react";
import { Upload, FileText, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { EmployeeDocumentItem } from "@/types";

/** Mirrors document_storage.ALLOWED_EXTENSIONS on the server. */
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv";
const MAX_BYTES = 10 * 1024 * 1024;

const DOCUMENT_TYPES = [
  { value: "ID_PROOF", label: "ID proof" },
  { value: "CONTRACT", label: "Contract" },
  { value: "TAX_FORM", label: "Tax form" },
  { value: "CERTIFICATE", label: "Certificate" },
  { value: "RESUME", label: "Resume" },
  { value: "OTHER", label: "Other" },
] as const;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface UploadDocumentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: () => void;
  /** Set when HR/Admin uploads against someone else; omitted uploads to self. */
  employeeId?: string;
}

export function UploadDocumentModal({
  open,
  onOpenChange,
  onUploaded,
  employeeId,
}: UploadDocumentModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState<string>("ID_PROOF");
  const [title, setTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const reset = useCallback(() => {
    setFile(null);
    setDocumentType("ID_PROOF");
    setTitle("");
    setUploading(false);
    setDragActive(false);
    if (inputRef.current) inputRef.current.value = "";
  }, []);

  // Checked client-side purely so the user hears about it before waiting on an
  // upload; the server enforces the same limits regardless.
  const accept = useCallback((picked: File) => {
    const ext = picked.name.slice(picked.name.lastIndexOf(".")).toLowerCase();
    if (!ext || !ACCEPT.split(",").includes(ext)) {
      toast.error(`Files of type "${ext || "unknown"}" are not accepted.`);
      return;
    }
    if (picked.size === 0) {
      toast.error("That file is empty.");
      return;
    }
    if (picked.size > MAX_BYTES) {
      toast.error(
        `That file is ${formatSize(picked.size)}. The limit is ${formatSize(MAX_BYTES)}.`
      );
      return;
    }
    setFile(picked);
    // Prefill the title from the filename, minus its extension.
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.[^.]+$/, ""));
    }
  }, [title]);

  const submit = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("document_type", documentType);
      if (title.trim()) form.append("document_name", title.trim());
      if (employeeId) form.append("employee_id", employeeId);

      const doc = await api.upload<EmployeeDocumentItem>("/documents/upload", form);
      toast.success(`Uploaded ${doc.document_name}.`);
      onUploaded();
      onOpenChange(false);
      reset();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to upload the document."
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) reset();
        onOpenChange(isOpen);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-primary" />
            Upload Document
          </DialogTitle>
          <DialogDescription>
            Add an ID proof, contract, tax form or certificate from your computer.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.[0]) accept(e.dataTransfer.files[0]);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragActive(false);
            }}
            onClick={() => inputRef.current?.click()}
            className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-all ${
              dragActive
                ? "border-primary bg-primary/5"
                : "border-pp-border-light hover:border-primary/50 hover:bg-muted/40"
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) accept(e.target.files[0]);
              }}
            />
            {file ? (
              <div className="flex items-center justify-center gap-3">
                <FileText className="h-8 w-8 shrink-0 text-primary" />
                <div className="min-w-0 text-left">
                  <p className="truncate text-sm font-medium text-pp-text">{file.name}</p>
                  <p className="t-meta text-pp-text-muted">
                    {formatSize(file.size)} · Click to replace
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 shrink-0 p-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-pp-text">
                  Drop a file here, or{" "}
                  <span className="text-primary underline">browse your computer</span>
                </p>
                <p className="t-meta text-pp-text-muted">
                  PDF, image or Office file, up to {formatSize(MAX_BYTES)}
                </p>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="t-meta font-medium text-pp-text">Document type</label>
              <Select value={documentType} onValueChange={(v) => setDocumentType(v ?? "OTHER")}>
                <SelectTrigger>
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  {DOCUMENT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="t-meta font-medium text-pp-text">Title</label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Aadhaar card"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-pp-border-light pt-4">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={uploading}>
            Cancel
          </Button>
          <Button disabled={!file || uploading} onClick={() => void submit()} className="gap-1.5">
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Upload
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
