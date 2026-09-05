"use client";

import React, { useState } from "react";
import {
  FileText,
  AlertTriangle,
  Search,
  Plus,
  Calendar,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
  Building,
} from "lucide-react";
import { INITIAL_CONTRACTS } from "@/data/mock-data";
import { ContractItem } from "@/types";
import { formatINR } from "@/lib/utils";
import { NavItemKey } from "@/components/layout/Sidebar";

interface ContractsViewProps {
  onSelectTab: (tab: NavItemKey) => void;
}

export function ContractsView({ onSelectTab }: ContractsViewProps) {
  const [contracts, setContracts] = useState<ContractItem[]>(INITIAL_CONTRACTS);
  const [searchQuery, setSearchQuery] = useState("");
  const [renewalSuccess, setRenewalSuccess] = useState<string | null>(null);

  const filteredContracts = contracts.filter(
    (c) =>
      c.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.contractCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.role.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleRenewContract = (contractId: string) => {
    setContracts((prev) =>
      prev.map((c) =>
        c.id === contractId
          ? {
              ...c,
              endDate: "31 Mar 2027",
              expiryDaysRemaining: 185,
              status: "Active",
            }
          : c
      )
    );
    setRenewalSuccess("Contract renewed for 6 months through 31 Mar 2027.");
    setTimeout(() => setRenewalSuccess(null), 3500);
  };

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              CONTRACT COMPLIANCE // LEGAL REGISTRY
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Employment Contracts &amp; Terms
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Binding employment agreements, non-disclosure terms, consultant renewals, and term validity telemetry.
          </p>
        </div>

        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={() => alert("New agreement template wizard opened.")}
            className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-bold flex items-center gap-xs transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Draft New Contract</span>
          </button>
        </div>
      </div>

      {/* Expiry Warning Callout */}
      <div className="p-md bg-surface-container-low border-l-4 border-secondary flex flex-col sm:flex-row sm:items-center justify-between gap-md shadow-sm border border-outline-variant/30">
        <div className="flex items-start gap-sm">
          <AlertTriangle className="w-5 h-5 text-secondary shrink-0 mt-0.5" />
          <div>
            <div className="font-headline-sm font-bold text-on-surface">
              Action Required: Amit Mehta&apos;s Term Validity Concludes in 5 Days
            </div>
            <p className="text-caption text-on-surface-variant">
              Consultant agreement #CTR-SAL-2023-009 concludes Sep 30, 2026. Automatic compensation freeze occurs on expiration.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleRenewContract("CON-002")}
          className="h-row-h-dense px-md bg-secondary text-surface font-label-md font-bold uppercase shrink-0 transition-transform active:scale-95 shadow-sm"
        >
          Initiate 6-Month Renewal →
        </button>
      </div>

      {/* Renewal Toast */}
      {renewalSuccess && (
        <div className="p-sm bg-tertiary-container/30 border border-tertiary text-tertiary font-bold text-caption flex items-center gap-xs shadow-md animate-in fade-in">
          <CheckCircle2 className="w-4 h-4" />
          <span>{renewalSuccess}</span>
        </div>
      )}

      {/* Contracts Table */}
      <div className="bg-surface-container-low border border-outline-variant/40 shadow-sm overflow-hidden">
        <div className="p-md bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
          <span className="font-headline-sm font-bold text-on-surface">
            Active Agreement Ledger ({contracts.length} Registered)
          </span>
          <div className="relative w-64">
            <Search className="w-4 h-4 absolute left-sm top-1/2 -translate-y-1/2 text-outline" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search contracts..."
              className="h-row-h-dense w-full bg-surface pl-8 pr-sm text-body-md font-body-md text-on-surface border border-outline-variant/40 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-body-md text-body-md border-collapse">
            <thead>
              <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption uppercase tracking-wider font-semibold">
                <th className="px-md">Agreement Code</th>
                <th className="px-md">Contracted Personnel</th>
                <th className="px-md">Agreement Type</th>
                <th className="px-md">Validity Window</th>
                <th className="px-md text-right">Annualized CTC</th>
                <th className="px-md text-center">Status</th>
                <th className="px-md text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-none bg-surface-container-low">
              {filteredContracts.map((c) => (
                <tr
                  key={c.id}
                  className="h-row-h-default hover:bg-surface-container transition-colors border-b border-outline-variant/10"
                >
                  <td className="px-md font-mono-tabular text-caption font-bold text-primary">
                    {c.contractCode}
                  </td>
                  <td className="px-md">
                    <div className="font-bold text-on-surface">{c.employeeName}</div>
                    <div className="text-caption text-outline">
                      {c.role} • {c.department}
                    </div>
                  </td>
                  <td className="px-md">
                    <span className="px-xs py-0.5 bg-surface-container text-caption font-caption text-on-surface uppercase font-mono-tabular">
                      {c.contractType}
                    </span>
                  </td>
                  <td className="px-md font-mono-tabular text-caption text-on-surface-variant">
                    {c.startDate} → {c.endDate}
                  </td>
                  <td className="px-md text-right font-mono-tabular text-on-surface font-bold">
                    {formatINR(c.ctcAnnual)}
                  </td>
                  <td className="px-md text-center">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold uppercase font-mono-tabular ${
                        c.status === "Expiring Soon"
                          ? "bg-secondary-container/40 text-secondary border border-secondary"
                          : "bg-tertiary-container/30 text-tertiary"
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-md text-right">
                    {c.status === "Expiring Soon" ? (
                      <button
                        type="button"
                        onClick={() => handleRenewContract(c.id)}
                        className="h-7 px-sm bg-secondary text-surface text-caption font-bold uppercase hover:bg-secondary/90 transition-colors"
                      >
                        Renew
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => alert(`Viewing PDF for ${c.contractCode}`)}
                        className="h-7 px-sm bg-surface-container hover:bg-surface-container-high text-on-surface text-caption font-semibold border border-outline-variant/40"
                      >
                        View NDA &amp; Terms
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
