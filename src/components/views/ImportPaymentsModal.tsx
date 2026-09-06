"use client";

import React, { useCallback, useRef, useState } from "react";
import {
  Upload,
  Download,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  FileCheck,
} from "lucide-react";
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
import { StatusBadge } from "@/components/erp";
import type { PaymentImportResult } from "@/types/api";
import { formatINR } from "@/lib/utils";

interface ImportPaymentsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

interface ParsedPreviewRow {
  rowNum: number;
  identifier: string;
  identifierType: string;
  amount: string;
  date: string;
  method: string;
  utr: string;
  status: string;
  notes: string;
  isValid: boolean;
  error?: string;
}

const ALIASES: Record<string, string[]> = {
  employee_code: [
    "employee_code",
    "employee",
    "emp_code",
    "emp_id",
    "employee_id",
    "empcode",
    "employee_no",
  ],
  employee_email: ["employee_email", "email", "work_email", "emp_email"],
  payslip_reference: [
    "payslip_reference",
    "payslip_ref",
    "slip_ref",
    "slip_reference",
    "payslip",
    "slip",
  ],
  payment_id: ["payment_id", "id"],
  amount: ["amount", "net_amount", "paid_amount", "net_salary", "payment_amount"],
  payment_date: ["payment_date", "date", "paid_date", "settlement_date", "value_date"],
  payment_method: ["payment_method", "method", "mode", "payment_mode"],
  transaction_reference: [
    "transaction_reference",
    "transaction_ref",
    "reference",
    "ref_no",
    "utr",
    "utr_number",
    "utr_no",
    "txn_ref",
    "txn_id",
    "cheque_no",
  ],
  status: ["status", "payment_status", "settlement_status"],
  notes: ["notes", "note", "remarks", "remark", "comment", "comments", "description"],
};

/** Mirrors the backend PaymentMethod enum (app/models/enums.py). */
const VALID_METHODS = ["BANK_TRANSFER", "CHEQUE", "CASH", "OTHER"];

/**
 * Accepts exactly the formats the server's `_parse_date` accepts, so a row
 * that previews as valid here is not rejected after upload.
 */
function isParseableDate(value: string): boolean {
  const v = value.trim();
  // Month/day allow 1-2 digits: the server's date.fromisoformat fallback
  // accepts unpadded values like 2026-4-1, so requiring zero-padding here
  // would reject rows the import would have handled fine.
  const patterns: [RegExp, number, number, number][] = [
    [/^(\d{4})-(\d{1,2})-(\d{1,2})$/, 1, 2, 3], // YYYY-M-D
    [/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, 1, 2, 3], // YYYY/M/D
    [/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, 3, 2, 1], // DD/MM/YYYY
    [/^(\d{1,2})-(\d{1,2})-(\d{4})$/, 3, 2, 1], // DD-MM-YYYY
  ];
  for (const [re, yi, mi, di] of patterns) {
    const m = re.exec(v);
    if (!m) continue;
    const year = Number(m[yi]);
    const month = Number(m[mi]);
    const day = Number(m[di]);
    // Ambiguous DD/MM vs MM/DD is left to the server, which tries both; only
    // clearly impossible components are rejected here.
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      // A DD/MM pattern with month > 12 may still parse server-side as MM/DD.
      if (yi === 3 && day >= 1 && day <= 12 && month >= 1 && month <= 31) return true;
      return false;
    }
    return year > 0;
  }
  return false;
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[\ufeff\s\-\.\/\\]+/g, "_");
}

function parseCSVLines(text: string): string[][] {
  const lines: string[][] = [];
  let row: string[] = [];
  let current = "";
  let insideQuote = false;

  const clean = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    const next = clean[i + 1];

    if (char === '"') {
      if (insideQuote && next === '"') {
        current += '"';
        i++;
      } else {
        insideQuote = !insideQuote;
      }
    } else if (char === "," && !insideQuote) {
      row.push(current);
      current = "";
    } else if (char === "\n" && !insideQuote) {
      row.push(current);
      if (row.some((cell) => cell.trim().length > 0)) {
        lines.push(row);
      }
      row = [];
      current = "";
    } else {
      current += char;
    }
  }

  if (current || row.length > 0) {
    row.push(current);
    if (row.some((cell) => cell.trim().length > 0)) {
      lines.push(row);
    }
  }

  return lines;
}

export function ImportPaymentsModal({
  open,
  onOpenChange,
  onSuccess,
}: ImportPaymentsModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewRows, setPreviewRows] = useState<ParsedPreviewRow[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [dragActive, setDragActive] = useState(false);
  // Non-zero only after a partial import, where the modal stays open to show
  // which rows were rejected. Drives the "N imported" confirmation banner so
  // the user knows the successful rows are already saved and must not be
  // re-uploaded.
  const [importedCount, setImportedCount] = useState(0);

  const resetState = useCallback(() => {
    setSelectedFile(null);
    setPreviewRows([]);
    setIsParsing(false);
    setIsImporting(false);
    setServerErrors([]);
    setImportedCount(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleDownloadTemplate = async () => {
    try {
      await api.download("/payments/template.csv", "payment-import-template.csv");
      toast.success("Payment import template downloaded.");
    } catch {
      // Fallback client-side generation if download helper hits an issue
      const sample =
        "employee_code,payslip_reference,payment_id,amount,payment_date,payment_method,transaction_reference,status,notes\n" +
        "EMP001,SLIP-2026-03-0001,,54000.00,2026-03-31,BANK_TRANSFER,UTR98765432101,PAID,HDFC NEFT settlement\n" +
        "EMP002,,,62500.00,2026-03-31,BANK_TRANSFER,UTR98765432102,PAID,Direct disbursement\n";
      const blob = new Blob([sample], { type: "text/csv;charset=utf-8" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "payment-import-template.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Payment import template downloaded.");
    }
  };

  const processFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Please upload a CSV file (.csv).");
      return;
    }

    setSelectedFile(file);
    setIsParsing(true);
    setServerErrors([]);
    setImportedCount(0);

    try {
      const text = await file.text();
      const rawRows = parseCSVLines(text);

      if (rawRows.length < 2) {
        toast.error("The CSV file appears to be empty or missing data rows.");
        setPreviewRows([]);
        setIsParsing(false);
        return;
      }

      const rawHeaders = rawRows[0].map((h) => normalizeHeader(h));
      const colMap: Record<string, number> = {};

      Object.entries(ALIASES).forEach(([canonical, aliasList]) => {
        const foundIdx = rawHeaders.findIndex((h) => aliasList.includes(h));
        if (foundIdx !== -1) {
          colMap[canonical] = foundIdx;
        }
      });

      const parsed: ParsedPreviewRow[] = [];

      for (let i = 1; i < rawRows.length; i++) {
        const cells = rawRows[i];
        if (!cells.some((c) => c.trim().length > 0)) continue;

        const getVal = (field: string) => {
          const idx = colMap[field];
          return idx !== undefined && cells[idx] !== undefined ? cells[idx].trim() : "";
        };

        const empCode = getVal("employee_code");
        const empEmail = getVal("employee_email");
        const slipRef = getVal("payslip_reference");
        const payId = getVal("payment_id");

        let identifier = "";
        let identifierType = "";
        if (empCode) {
          identifier = empCode;
          identifierType = "Code";
        } else if (empEmail) {
          identifier = empEmail;
          identifierType = "Email";
        } else if (slipRef) {
          identifier = slipRef;
          identifierType = "Slip";
        } else if (payId) {
          identifier = payId.slice(0, 8) + "...";
          identifierType = "ID";
        }

        const amtStr = getVal("amount");
        const rawDate = getVal("payment_date");
        const dateStr = rawDate || "Today";
        const methodStr = (getVal("payment_method") || "BANK_TRANSFER").toUpperCase();
        const utrStr = getVal("transaction_reference");
        const statusStr = (getVal("status") || "PAID").toUpperCase();
        const notesStr = getVal("notes");

        let isValid = true;
        let errorMsg = "";

        if (!identifier) {
          isValid = false;
          errorMsg = "Missing identifier: provide employee_code, payslip_reference, or payment_id.";
        } else if (
          statusStr &&
          !["PAID", "PROCESSING", "PENDING", "FAILED"].includes(statusStr)
        ) {
          isValid = false;
          errorMsg = `Invalid status: ${statusStr}. Allowed: PAID, PROCESSING, PENDING, FAILED.`;
        } else if (!VALID_METHODS.includes(methodStr)) {
          // Mirrors the server's PaymentMethod enum. Without this the row
          // previewed as "ready" and only failed after upload.
          isValid = false;
          errorMsg = `Invalid payment method: ${methodStr}. Allowed: ${VALID_METHODS.join(", ")}.`;
        } else if (rawDate && !isParseableDate(rawDate)) {
          isValid = false;
          errorMsg = `Invalid date format: ${rawDate}. Expected YYYY-MM-DD or DD/MM/YYYY.`;
        } else if (amtStr) {
          const num = Number(amtStr.replace(/,/g, ""));
          if (isNaN(num) || num < 0) {
            isValid = false;
            errorMsg = `Invalid amount: ${amtStr}`;
          }
        }

        parsed.push({
          rowNum: i + 1,
          identifier: identifier || "—",
          identifierType: identifierType || "Missing",
          amount: amtStr ? (isNaN(Number(amtStr.replace(/,/g, ""))) ? amtStr : formatINR(Number(amtStr.replace(/,/g, "")))) : "Auto from slip",
          date: dateStr,
          method: methodStr,
          utr: utrStr || "—",
          status: statusStr,
          notes: notesStr,
          isValid,
          error: errorMsg,
        });
      }

      setPreviewRows(parsed);
      if (parsed.length === 0) {
        toast.warning("No data rows found in this file.");
      }
    } catch {
      toast.error("Failed to read CSV file. Please verify file format.");
    } finally {
      setIsParsing(false);
    }
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      void processFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
  };

  /**
   * Saves the rejected rows as their own CSV so the user can correct just
   * those and re-upload, instead of hunting them down in the original file.
   */
  const handleDownloadErrors = () => {
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const body = serverErrors.map((line) => {
      // [\s\S] rather than the /s flag, which needs an es2018+ target.
      const match = /^Row (\d+): ([\s\S]*)$/.exec(line);
      return match
        ? `${match[1]},${escape(match[2])}`
        : `,${escape(line)}`;
    });
    const csv = ["row,error", ...body].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "payment-import-errors.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleConfirmImport = async () => {
    if (!selectedFile) return;

    setIsImporting(true);
    setServerErrors([]);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await api.upload<PaymentImportResult>(
        "/payments/import-csv",
        formData
      );

      if (res.failed_count > 0 && res.successful_count === 0) {
        // All rows failed
        const errList = res.errors.map((e) => `Row ${e.row}: ${e.message}`);
        setServerErrors(errList);
        setImportedCount(0);
        toast.error(`Import failed: 0 of ${res.total_rows} records could be processed.`);
      } else if (res.failed_count > 0) {
        // Partial success. The modal deliberately stays OPEN: the rejected
        // rows are the only record of what still needs fixing, and closing
        // here ran resetState(), which cleared the very list we just set.
        // The table behind refreshes via onSuccess() so the imported rows
        // are already visible once the user dismisses this.
        const errList = res.errors.map((e) => `Row ${e.row}: ${e.message}`);
        setServerErrors(errList);
        setImportedCount(res.successful_count);
        toast.warning(
          `Import partially completed: ${res.successful_count} processed (${res.created_count} created, ${res.updated_count} updated), ${res.failed_count} skipped.`
        );
        onSuccess();
      } else {
        // Complete success
        toast.success(
          `Successfully processed ${res.successful_count} payment record${res.successful_count === 1 ? "" : "s"} (${res.created_count} created, ${res.updated_count} updated).`
        );
        onSuccess();
        onOpenChange(false);
        resetState();
      }
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to import payment records."
      );
    } finally {
      setIsImporting(false);
    }
  };

  const validCount = previewRows.filter((r) => r.isValid).length;
  const invalidCount = previewRows.filter((r) => !r.isValid).length;

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) resetState();
        onOpenChange(isOpen);
      }}
    >
      <DialogContent className="max-h-[92vh] flex flex-col sm:max-w-3xl overflow-hidden p-0 gap-0">
        {/* Modal Header */}
        <div className="p-6 border-b border-pp-border-light bg-card">
          <DialogHeader>
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <DialogTitle className="text-xl font-semibold text-pp-text flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-primary" />
                  Import Payment CSV
                </DialogTitle>
                <DialogDescription className="text-sm text-pp-text-secondary">
                  Upload payout settlements, bank statement results, or bulk disbursement updates.
                </DialogDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 gap-1.5"
                onClick={handleDownloadTemplate}
              >
                <Download className="h-3.5 w-3.5" />
                Download Template
              </Button>
            </div>
          </DialogHeader>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* Criteria Guidance Box */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 text-xs space-y-2">
            <div className="font-semibold text-primary flex items-center gap-1.5 text-sm">
              <FileCheck className="h-4 w-4" />
              CSV Matching Criteria & Supported Columns
            </div>
            <p className="text-pp-text-secondary leading-relaxed">
              Match payments by providing at least one identifier per row:{" "}
              <strong className="text-pp-text">employee_code</strong> (e.g. EMP001),{" "}
              <strong className="text-pp-text">payslip_reference</strong> (e.g. SLIP-2026-03-0001), or{" "}
              <strong className="text-pp-text">payment_id</strong>.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              <div className="bg-card/70 border border-pp-border-light rounded p-2">
                <span className="font-medium text-pp-text block">Identifier:</span>
                <span className="text-pp-text-muted">employee_code, payslip_ref</span>
              </div>
              <div className="bg-card/70 border border-pp-border-light rounded p-2">
                <span className="font-medium text-pp-text block">Status:</span>
                <span className="text-pp-text-muted">PAID, PROCESSING, FAILED</span>
              </div>
              <div className="bg-card/70 border border-pp-border-light rounded p-2">
                <span className="font-medium text-pp-text block">Reference:</span>
                <span className="text-pp-text-muted">transaction_reference / UTR</span>
              </div>
              <div className="bg-card/70 border border-pp-border-light rounded p-2">
                <span className="font-medium text-pp-text block">Amount & Date:</span>
                <span className="text-pp-text-muted">amount, payment_date</span>
              </div>
            </div>
          </div>

          {/* Upload Dropzone */}
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={`border-2 border-dashed rounded-xl p-6 text-center transition-all cursor-pointer ${
              dragActive
                ? "border-primary bg-primary/5 scale-[0.99]"
                : "border-pp-border-light hover:border-primary/50 hover:bg-muted/40"
            }`}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  void processFile(e.target.files[0]);
                }
              }}
            />
            <div className="flex flex-col items-center justify-center gap-2">
              <div className="h-11 w-11 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <Upload className="h-5 w-5" />
              </div>
              {selectedFile ? (
                <div>
                  <p className="font-medium text-pp-text text-sm">{selectedFile.name}</p>
                  <p className="t-meta text-pp-text-muted">
                    {(selectedFile.size / 1024).toFixed(1)} KB · Click or drag to replace
                  </p>
                </div>
              ) : (
                <div>
                  <p className="font-medium text-pp-text text-sm">
                    Drop your CSV here, or{" "}
                    <span className="text-primary underline">browse file</span>
                  </p>
                  <p className="t-meta text-pp-text-muted">Standard .csv files up to 10MB</p>
                </div>
              )}
            </div>
          </div>

          {/* Parsing Spinner */}
          {isParsing && (
            <div className="flex items-center justify-center gap-2 py-4 text-sm text-pp-text-secondary">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Parsing CSV records...
            </div>
          )}

          {/* Preview Section */}
          {previewRows.length > 0 && !isParsing && (
            <div className="space-y-3">
              {/* Summary Badges */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-pp-text uppercase tracking-wider">
                    Parsed Preview
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-pp-text">
                    {previewRows.length} rows total
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    {validCount} ready
                  </span>
                  {invalidCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800 flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      {invalidCount} invalid
                    </span>
                  )}
                </div>
              </div>

              {/* Row Errors Alert */}
              {invalidCount > 0 && (
                <div className="rounded-md border border-amber-300/80 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    Issues detected in {invalidCount} row{invalidCount === 1 ? "" : "s"} (these rows will be skipped):
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 max-h-24 overflow-y-auto">
                    {previewRows
                      .filter((r) => !r.isValid)
                      .map((r) => (
                        <li key={r.rowNum}>
                          Row {r.rowNum}: {r.error}
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              {/* Partial-import confirmation: the valid rows are already
                  saved, so the user must not re-upload the whole file. */}
              {importedCount > 0 && (
                <div className="rounded-md border border-emerald-300/80 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <div className="font-semibold flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {importedCount} payment record{importedCount === 1 ? "" : "s"} imported and saved.
                  </div>
                  <p className="pl-5 pt-0.5">
                    Only the rows listed below were skipped. Fix and re-upload just
                    those - re-importing the whole file is safe but unnecessary.
                  </p>
                </div>
              )}

              {/* Server Errors Alert */}
              {serverErrors.length > 0 && (
                <div className="rounded-md border border-rose-300/80 bg-rose-50/70 p-3 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="font-semibold flex items-center gap-1">
                      <XCircle className="h-3.5 w-3.5 text-rose-600" />
                      {serverErrors.length} row{serverErrors.length === 1 ? "" : "s"} rejected by the server:
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 shrink-0 gap-1 px-2 text-[11px]"
                      onClick={handleDownloadErrors}
                    >
                      <Download className="h-3 w-3" />
                      Download errors
                    </Button>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 max-h-40 overflow-y-auto">
                    {serverErrors.map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-md border border-pp-border-light overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-muted/70 text-pp-text-secondary sticky top-0 border-b border-pp-border-light">
                    <tr>
                      <th className="p-2.5 font-medium">Row</th>
                      <th className="p-2.5 font-medium">Identifier</th>
                      <th className="p-2.5 font-medium">Amount</th>
                      <th className="p-2.5 font-medium">Date</th>
                      <th className="p-2.5 font-medium">Method</th>
                      <th className="p-2.5 font-medium">UTR / Ref</th>
                      <th className="p-2.5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pp-border-light">
                    {previewRows.slice(0, 50).map((row) => (
                      <tr
                        key={row.rowNum}
                        className={row.isValid ? "hover:bg-muted/30" : "bg-rose-50/30 dark:bg-rose-950/20"}
                      >
                        <td className="p-2.5 font-mono text-pp-text-muted">{row.rowNum}</td>
                        <td className="p-2.5">
                          <div className="font-medium text-pp-text">{row.identifier}</div>
                          <div className="text-[10px] text-pp-text-muted">by {row.identifierType}</div>
                        </td>
                        <td className="p-2.5 font-mono">{row.amount}</td>
                        <td className="p-2.5 text-pp-text-muted">{row.date}</td>
                        <td className="p-2.5 text-pp-text-muted text-[11px]">{row.method}</td>
                        <td className="p-2.5 font-mono text-pp-text">{row.utr}</td>
                        <td className="p-2.5">
                          <StatusBadge status={row.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {previewRows.length > 50 && (
                <p className="text-[11px] text-pp-text-muted text-center">
                  Showing first 50 of {previewRows.length} rows. All {validCount} valid rows will be imported.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-pp-border-light bg-card flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={isImporting}
          >
            Cancel
          </Button>

          <div className="flex items-center gap-2">
            {/* After a partial import the successful rows are already saved,
                so the primary action becomes Done - pressing Import again
                would re-send rows that have already been applied. */}
            {importedCount > 0 ? (
              <Button
                type="button"
                variant="default"
                onClick={() => onOpenChange(false)}
                className="gap-1.5"
              >
                <CheckCircle2 className="h-4 w-4" />
                Done
              </Button>
            ) : (
              <Button
                type="button"
                variant="default"
                disabled={!selectedFile || validCount === 0 || isImporting}
                onClick={() => void handleConfirmImport()}
                className="gap-1.5"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Importing Payments...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Import {validCount > 0 ? `${validCount} Payment${validCount === 1 ? "" : "s"}` : "Payments"}
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
