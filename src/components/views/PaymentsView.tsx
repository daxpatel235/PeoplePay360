"use client";

import React, { useState } from "react";
import {
  Banknote,
  Download,
  CheckCircle2,
  Building,
  RefreshCw,
  Search,
  ShieldCheck,
  CreditCard,
  Send,
} from "lucide-react";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";
import { formatINR } from "@/lib/utils";

interface DisbursementBatch {
  id: string;
  bankName: string;
  batchRef: string;
  accountNumber: string;
  headcount: number;
  totalNetDisbursed: number;
  channel: "NACH ACH-CR" | "NEFT Bulk" | "RTGS Priority";
  status: "Settled" | "Processing" | "Queued";
  processedTime: string;
}

const DISBURSEMENT_BATCHES: DisbursementBatch[] = [
  {
    id: "DISB-01",
    bankName: "HDFC Bank Corporate CMS",
    batchRef: "CMS-HDFC-992104",
    accountNumber: "0012034009210",
    headcount: 78,
    totalNetDisbursed: 4410000,
    channel: "NACH ACH-CR",
    status: "Settled",
    processedTime: "30 Sep 2026 14:10 IST",
  },
  {
    id: "DISB-02",
    bankName: "ICICI Corporate E-Banking",
    batchRef: "CMS-ICIC-881290",
    accountNumber: "049205001290",
    headcount: 36,
    totalNetDisbursed: 2040000,
    channel: "NEFT Bulk",
    status: "Settled",
    processedTime: "30 Sep 2026 14:15 IST",
  },
  {
    id: "DISB-03",
    bankName: "State Bank of India Corporate",
    batchRef: "CMS-SBI-330192",
    accountNumber: "38910294810",
    headcount: 14,
    totalNetDisbursed: 800000,
    channel: "NEFT Bulk",
    status: "Settled",
    processedTime: "30 Sep 2026 14:22 IST",
  },
];

export function PaymentsView() {
  const [batches] = useState<DisbursementBatch[]>(DISBURSEMENT_BATCHES);

  const handleDownloadNACH = (ref: string) => {
    const text = `101,HDFC0001245,PEOPLEPAY360,${ref},20260930,7250000\n` +
      INITIAL_EMPLOYEES.map((e) => `CR,${e.ifsc},${e.bankAccount},${e.baseWage * 1.32},${e.name}`).join("\n");
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `NACH_${ref}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-2 h-2 rounded-full bg-tertiary animate-pulse" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              BANKING INTEGRATION // NACH DISBURSEMENT ENGINE
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Corporate Banking Payouts &amp; Settlements
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Host-to-Host (H2H) and SFTP banking file generator compliant with NPCI NACH/APBS protocol.
          </p>
        </div>

        <div className="flex items-center gap-sm">
          <button
            type="button"
            onClick={() => handleDownloadNACH("CONSOLIDATED_ALL")}
            className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-bold flex items-center gap-xs transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Generate NACH Clearing File</span>
          </button>
        </div>
      </div>

      {/* Gateway Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-md">
        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">Total Disbursed (Sep)</div>
            <div className="text-headline-md font-bold text-tertiary font-mono-tabular">₹72,50,000</div>
            <div className="text-caption text-outline">128 Beneficiaries Credited</div>
          </div>
          <Building className="w-8 h-8 text-primary" />
        </div>

        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">H2H SFTP Gateway</div>
            <div className="text-headline-md font-bold text-on-surface font-mono-tabular">HDFC CMS Active</div>
            <div className="text-caption text-tertiary flex items-center gap-1 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Mutual TLS 1.3 Verified
            </div>
          </div>
          <ShieldCheck className="w-8 h-8 text-tertiary" />
        </div>

        <div className="p-md bg-surface-container-low border border-outline-variant/30 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-caption text-outline uppercase font-semibold">UTR Settlement Time</div>
            <div className="text-headline-md font-bold text-secondary font-mono-tabular">0.4 Seconds</div>
            <div className="text-caption text-outline">Instant NPCI Ack</div>
          </div>
          <CreditCard className="w-8 h-8 text-secondary" />
        </div>
      </div>

      {/* Bank Batches Table */}
      <div className="bg-surface-container-low border border-outline-variant/40 shadow-sm overflow-hidden">
        <div className="p-md bg-surface-container flex items-center justify-between border-b border-outline-variant/30">
          <span className="font-headline-sm font-bold text-on-surface">
            Disbursement Batch Transmissions (September 2026 Cycle)
          </span>
          <span className="font-mono-tabular text-caption text-tertiary font-bold">
            100% RECONCILED
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-body-md text-body-md border-collapse">
            <thead>
              <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption uppercase tracking-wider font-semibold">
                <th className="px-md">Corporate Gateway</th>
                <th className="px-md">Batch Reference</th>
                <th className="px-md">Debit Account</th>
                <th className="px-md">Channel</th>
                <th className="px-md text-right">Headcount</th>
                <th className="px-md text-right">Batch Net Total</th>
                <th className="px-md text-center">Status</th>
                <th className="px-md text-right">File Output</th>
              </tr>
            </thead>
            <tbody className="divide-none bg-surface-container-low">
              {batches.map((b) => (
                <tr
                  key={b.id}
                  className="h-row-h-default hover:bg-surface-container transition-colors border-b border-outline-variant/10"
                >
                  <td className="px-md font-bold text-on-surface py-xs">
                    {b.bankName}
                  </td>
                  <td className="px-md font-mono-tabular text-caption font-bold text-primary">
                    {b.batchRef}
                  </td>
                  <td className="px-md font-mono-tabular text-caption text-outline">
                    {b.accountNumber}
                  </td>
                  <td className="px-md font-mono-tabular text-caption text-secondary font-semibold">
                    {b.channel}
                  </td>
                  <td className="px-md text-right font-mono-tabular text-on-surface">
                    {b.headcount}
                  </td>
                  <td className="px-md text-right font-mono-tabular font-bold text-tertiary">
                    {formatINR(b.totalNetDisbursed)}
                  </td>
                  <td className="px-md text-center">
                    <span className="px-1.5 py-0.5 bg-tertiary-container/30 text-tertiary text-[10px] font-bold uppercase font-mono-tabular">
                      {b.status}
                    </span>
                  </td>
                  <td className="px-md text-right">
                    <button
                      type="button"
                      onClick={() => handleDownloadNACH(b.batchRef)}
                      className="h-7 px-sm bg-surface-container hover:bg-surface-container-high text-primary hover:text-on-surface text-caption font-bold flex items-center gap-1 ml-auto border border-outline-variant/40"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .TXT</span>
                    </button>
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
