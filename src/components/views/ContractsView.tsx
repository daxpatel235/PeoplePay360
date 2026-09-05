"use client";

import React, { useState } from "react";
import { Plus, Search, AlertTriangle } from "lucide-react";
import { INITIAL_CONTRACTS } from "@/data/mock-data";
import { ContractItem, Department } from "@/types";
import { PageShell, PageHeader, Toolbar, DataTable, StatusBadge, KpiCard } from "@/components/erp";
import type { Column } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuth } from "@/context/AuthContext";
import { formatINR } from "@/lib/utils";
import { toast } from "sonner";

const DEPARTMENTS: Department[] = ["Engineering", "Product", "Sales", "Finance", "HR", "Operations"];
const CONTRACT_TYPES: ContractItem["contractType"][] = [
  "Full-Time Standard",
  "Executive Contract",
  "Consultant Term",
  "Probationary",
];

const EMPTY_DRAFT = {
  employeeName: "",
  role: "",
  department: "Engineering" as Department,
  contractType: "Full-Time Standard" as ContractItem["contractType"],
  startDate: "",
  endDate: "",
  ctcAnnual: "",
};

export function ContractsView() {
  const { can } = useAuth();
  const canEdit = can("contract:edit");
  const [contracts, setContracts] = useState<ContractItem[]>(INITIAL_CONTRACTS);
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const openSheet = () => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setIsOpen(true);
  };

  const submit = () => {
    const nextErrors: Record<string, string> = {};
    if (!draft.employeeName.trim()) nextErrors.employeeName = "Employee name is required";
    if (!draft.role.trim()) nextErrors.role = "Role is required";
    if (!draft.startDate) nextErrors.startDate = "Start date is required";
    if (!draft.endDate) nextErrors.endDate = "End date is required";
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate)
      nextErrors.endDate = "End date must be after the start date";
    const ctc = Number(draft.ctcAnnual);
    if (!draft.ctcAnnual || Number.isNaN(ctc) || ctc <= 0)
      nextErrors.ctcAnnual = "Enter a valid annual CTC";

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const expiryDaysRemaining = Math.round(
      (new Date(draft.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );

    const contract: ContractItem = {
      id: `CTR-${Date.now()}`,
      contractCode: `CTR-DRAFT-${new Date().getFullYear()}-${String(contracts.length + 1).padStart(3, "0")}`,
      employeeId: "PENDING",
      employeeName: draft.employeeName.trim(),
      role: draft.role.trim(),
      department: draft.department,
      contractType: draft.contractType,
      startDate: draft.startDate,
      endDate: draft.endDate,
      expiryDaysRemaining,
      ctcAnnual: ctc,
      status: "Draft",
    };

    setContracts((prev) => [contract, ...prev]);
    setIsOpen(false);
    toast.success(`Contract draft for ${contract.employeeName} started`);
  };

  const filtered = contracts.filter((c) => {
    const q = query.trim().toLowerCase();
    return (
      !q ||
      c.employeeName.toLowerCase().includes(q) ||
      c.contractCode.toLowerCase().includes(q) ||
      c.role.toLowerCase().includes(q)
    );
  });

  const expiring = contracts.filter((c) => c.status === "Expiring Soon");

  const renew = (id: string) => {
    setContracts((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, endDate: "31 Mar 2027", expiryDaysRemaining: 185, status: "Active" }
          : c
      )
    );
    toast.success("Contract renewed through 31 Mar 2027");
  };

  const columns: Column<ContractItem>[] = [
    {
      key: "code",
      header: "Contract",
      render: (c) => <span className="num font-medium text-pp-text">{c.contractCode}</span>,
    },
    {
      key: "employee",
      header: "Employee",
      render: (c) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-pp-text">{c.employeeName}</div>
          <div className="truncate t-meta text-pp-text-muted">
            {c.role} · {c.department}
          </div>
        </div>
      ),
    },
    { key: "type", header: "Type", hideBelow: "lg", render: (c) => c.contractType },
    {
      key: "period",
      header: "Validity",
      hideBelow: "md",
      render: (c) => (
        <span className="num text-pp-text-secondary">
          {c.startDate} to {c.endDate}
        </span>
      ),
    },
    { key: "ctc", header: "Annual CTC", numeric: true, render: (c) => formatINR(c.ctcAnnual) },
    { key: "status", header: "Status", width: "120px", render: (c) => <StatusBadge status={c.status} /> },
    {
      key: "actions",
      header: "",
      width: "90px",
      render: (c) =>
        canEdit && c.status === "Expiring Soon" ? (
          <Button size="sm" variant="outline" className="h-7" onClick={() => renew(c.id)}>
            Renew
          </Button>
        ) : null,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Contracts"
        description="Employment agreements, terms, and renewal tracking."
        actions={
          canEdit && (
            <Button onClick={openSheet}>
              <Plus className="h-4 w-4" /> New Contract
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total Contracts" value={contracts.length} />
        <KpiCard
          label="Active"
          value={contracts.filter((c) => c.status === "Active").length}
          tone="success"
        />
        <KpiCard label="Expiring Soon" value={expiring.length} tone="warning" icon={AlertTriangle} />
        <KpiCard
          label="Contracted Value"
          value={formatINR(contracts.reduce((s, c) => s + c.ctcAnnual, 0))}
        />
      </div>

      <Toolbar>
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-pp-text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search contract code, employee, or position"
            className="pl-8"
          />
        </div>
        <span className="ml-auto t-meta text-pp-text-muted">{filtered.length} records</span>
      </Toolbar>

      <DataTable
        columns={columns}
        rows={filtered}
        getRowId={(c) => c.id}
        emptyMessage="No contracts found"
      />

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>New Contract</SheetTitle>
            <SheetDescription>
              Start a draft employment agreement. It will appear as a Draft until finalized.
            </SheetDescription>
          </SheetHeader>

          <form
            id="contract-form"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="space-y-3 px-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Employee Name" error={errors.employeeName}>
                <Input
                  value={draft.employeeName}
                  onChange={(e) => setDraft((d) => ({ ...d, employeeName: e.target.value }))}
                  placeholder="e.g. Aditi Sharma"
                />
              </Field>
              <Field label="Role" error={errors.role}>
                <Input
                  value={draft.role}
                  onChange={(e) => setDraft((d) => ({ ...d, role: e.target.value }))}
                  placeholder="e.g. Systems Engineer"
                />
              </Field>
              <Field label="Department">
                <Select
                  value={draft.department}
                  onValueChange={(v) => v && setDraft((d) => ({ ...d, department: v as Department }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DEPARTMENTS.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Contract Type">
                <Select
                  value={draft.contractType}
                  onValueChange={(v) =>
                    v && setDraft((d) => ({ ...d, contractType: v as ContractItem["contractType"] }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONTRACT_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Start Date" error={errors.startDate}>
                <Input
                  value={draft.startDate}
                  onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
                  type="date"
                />
              </Field>
              <Field label="End Date" error={errors.endDate}>
                <Input
                  value={draft.endDate}
                  onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                  type="date"
                />
              </Field>
            </div>
            <Field label="Annual CTC" error={errors.ctcAnnual}>
              <Input
                value={draft.ctcAnnual}
                onChange={(e) => setDraft((d) => ({ ...d, ctcAnnual: e.target.value }))}
                type="number"
                min={0}
                placeholder="0"
                className="num"
              />
            </Field>
          </form>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="contract-form">
              Start Draft
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="t-label text-pp-text">{label}</Label>
      {children}
      {error && <p className="t-meta text-pp-error">{error}</p>}
    </div>
  );
}
