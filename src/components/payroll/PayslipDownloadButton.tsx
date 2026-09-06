"use client";

import React, { useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";

/**
 * Payslip download and print, shared by every screen that lists payslips.
 *
 * The PDF is rendered server-side (see backend PayslipDocumentService), so
 * all four roles get a byte-identical document, and the backend's ownership
 * rule decides who may fetch which payslip: an employee can only download
 * their own, payroll roles can download anyone's. Nothing about that is
 * enforced here - this component just surfaces the action.
 */

interface Props {
  payslipId: string;
  /** Used only if the server sends no filename of its own. */
  fallbackName?: string;
  size?: "sm" | "default" | "icon";
  variant?: "default" | "outline" | "ghost";
  /** Hide the text label, leaving just the icon (for tight table rows). */
  iconOnly?: boolean;
  className?: string;
}

export function PayslipDownloadButton({
  payslipId,
  fallbackName = "payslip.pdf",
  size = "sm",
  variant = "outline",
  iconOnly = false,
  className,
}: Props) {
  const [busy, setBusy] = useState(false);

  const handleDownload = async () => {
    setBusy(true);
    try {
      await api.download(`/payslips/${payslipId}/pdf`, fallbackName);
      toast.success("Payslip downloaded.");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not download the payslip."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      size={size}
      variant={variant}
      className={className}
      onClick={handleDownload}
      disabled={busy}
      title="Download this payslip as a PDF"
      aria-label="Download payslip PDF"
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Download className="h-3.5 w-3.5" />
      )}
      {!iconOnly && <span className="ml-1.5">PDF</span>}
    </Button>
  );
}

/**
 * Opens the payslip PDF in a new tab and asks the browser to print it.
 *
 * The PDF is fetched with the bearer token and handed to the tab as a blob
 * URL: a plain `window.open` of the API path would arrive unauthenticated
 * and 401. Printing is triggered from the viewer itself, since a
 * cross-origin blob in an iframe cannot be driven reliably.
 */
export function PayslipPrintButton({
  payslipId,
  size = "sm",
  variant = "ghost",
  iconOnly = false,
  className,
}: Omit<Props, "fallbackName">) {
  const [busy, setBusy] = useState(false);

  const handlePrint = async () => {
    setBusy(true);
    try {
      const url = await api.blobUrl(`/payslips/${payslipId}/pdf`);
      const win = window.open(url, "_blank");
      if (!win) {
        toast.error("Allow pop-ups for this site to print the payslip.");
        window.URL.revokeObjectURL(url);
        return;
      }
      // Give the embedded viewer a moment to lay the document out before
      // asking it to print; without this the dialog can open on a blank page.
      win.addEventListener("load", () => {
        setTimeout(() => win.print(), 250);
      });
      // The tab owns the blob now; release our handle once it has loaded.
      setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not open the payslip."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      size={size}
      variant={variant}
      className={className}
      onClick={handlePrint}
      disabled={busy}
      title="Open this payslip and print it"
      aria-label="Print payslip"
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Printer className="h-3.5 w-3.5" />
      )}
      {!iconOnly && <span className="ml-1.5">Print</span>}
    </Button>
  );
}
