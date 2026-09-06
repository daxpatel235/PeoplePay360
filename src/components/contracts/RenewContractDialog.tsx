"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { ContractRead } from "@/types/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatINR } from "@/lib/utils";

const TERM_PRESETS = [
  { label: "6 months", months: 6 },
  { label: "1 year", months: 12 },
  { label: "2 years", months: 24 },
] as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Adds `days` to an ISO date without touching the local timezone.
 * Returns "" for anything that isn't a well-formed date, rather than
 * throwing - callers render off the empty string (read-only field, disabled
 * presets) instead of crashing the page.
 */
function addDays(iso: string | null | undefined, days: number): string {
  if (!iso || !ISO_DATE.test(iso)) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Adds whole months, clamping to the last valid day (31 Jan + 1mo -> 28 Feb). */
function addMonths(iso: string, months: number): string {
  if (!iso || !ISO_DATE.test(iso)) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)
  ).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString().slice(0, 10);
}

/**
 * Renews a fixed-term contract by creating its successor.
 *
 * The backend refuses two ACTIVE contracts covering the same day
 * (CONCURRENT_ACTIVE_CONTRACTS), so the successor must begin the day after
 * the current one ends - that start date is derived here, not typed, and the
 * field is read-only for exactly that reason. Terms carry over from the
 * expiring contract by default so a renewal is a one-click action when
 * nothing has changed.
 */
export function RenewContractDialog(props: {
  contract: ContractRead | null;
  employeeName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRenewed: () => void | Promise<void>;
}) {
  const { contract, open } = props;
  // Both this component and its caller (e.g. EmployeeDetailView) render on
  // every parent update regardless of `open` - Dialog only controls
  // visibility, not mounting. RenewForm computes derived dates in its render
  // body, so it must not mount until the dialog is actually open, or it runs
  // on every page load against whatever contract happens to be selected.
  if (!contract || !open) return null;
  // Keyed by contract id so reopening for a different contract re-seeds the
  // form from props on first render instead of carrying over stale state.
  return <RenewForm key={contract.id} {...props} contract={contract} />;
}

function RenewForm({
  contract,
  employeeName,
  open,
  onOpenChange,
  onRenewed,
}: {
  contract: ContractRead;
  employeeName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRenewed: () => void | Promise<void>;
}) {
  // The successor starts the day the current contract stops covering.
  const startDate = contract.end_date ? addDays(contract.end_date, 1) : "";

  const [wage, setWage] = useState(contract.wage);
  const [endDate, setEndDate] = useState(
    startDate ? addMonths(startDate, 12) : ""
  );
  const [status, setStatus] = useState("DRAFT");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const applyPreset = (months: number) => {
    if (startDate) setEndDate(addMonths(startDate, months));
  };

  const submit = async () => {
    const amount = Number(wage);
    if (!wage || Number.isNaN(amount) || amount < 0) {
      setError("Enter a valid wage.");
      return;
    }
    if (!endDate || endDate <= startDate) {
      setError("The new end date must be after the start date.");
      return;
    }

    setSubmitting(true);
    try {
      await api.post<ContractRead>("/contracts", {
        employee_id: contract.employee_id,
        start_date: startDate,
        end_date: endDate,
        wage,
        wage_type: contract.wage_type,
        employment_type: contract.employment_type,
        salary_structure_id: contract.salary_structure_id ?? undefined,
        working_schedule_id: contract.working_schedule_id ?? undefined,
        department: contract.department ?? undefined,
        job_position: contract.job_position ?? undefined,
        status,
      });
      toast.success(
        status === "ACTIVE"
          ? "Contract renewed and activated."
          : "Renewal created as a draft. Activate it once approved."
      );
      onOpenChange(false);
      await onRenewed();
    } catch (err) {
      // CONCURRENT_ACTIVE_CONTRACTS carries a precise explanation; show it
      // inline rather than as a toast that disappears.
      setError(
        err instanceof ApiError ? err.message : "Failed to create the renewal."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Renew Contract</DialogTitle>
          <DialogDescription>
            Creates a successor to {contract.contract_number}
            {employeeName ? ` for ${employeeName}` : ""}, starting the day after
            the current contract ends. The existing contract is left untouched
            and runs to its own end date.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-md border border-pp-border-light bg-[#F8FAFC] p-2.5 t-secondary text-pp-text-secondary">
            Current: {contract.start_date} to {contract.end_date} ·{" "}
            {formatINR(Number(contract.wage) || 0)} /
            {contract.wage_type.toLowerCase()}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="t-label text-pp-text">New Start Date</Label>
              <Input value={startDate} readOnly disabled className="num" />
              <p className="t-meta text-pp-text-muted">
                Day after the current contract ends.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="t-label text-pp-text">New End Date</Label>
              <Input
                type="date"
                value={endDate}
                min={addDays(startDate, 1)}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setError("");
                }}
                className="num"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TERM_PRESETS.map((p) => (
              <Button
                key={p.label}
                type="button"
                variant="outline"
                size="sm"
                className="h-7"
                onClick={() => applyPreset(p.months)}
              >
                {p.label}
              </Button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="t-label text-pp-text">Wage</Label>
              <Input
                type="number"
                min={0}
                value={wage}
                onChange={(e) => {
                  setWage(e.target.value);
                  setError("");
                }}
                className="num"
              />
              <p className="t-meta text-pp-text-muted">
                Carried over; edit to apply a revision.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="t-label text-pp-text">Status</Label>
              <Select value={status} onValueChange={(v) => v && setStatus(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DRAFT">Draft</SelectItem>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                </SelectContent>
              </Select>
              <p className="t-meta text-pp-text-muted">
                Draft keeps it unapproved until you activate it.
              </p>
            </div>
          </div>

          {error && <p className="t-meta text-pp-error">{error}</p>}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="button" disabled={submitting} onClick={() => void submit()}>
            {submitting ? "Creating..." : "Create Renewal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
