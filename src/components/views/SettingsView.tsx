"use client";

import React, { useState } from "react";
import {
  Settings as SettingsIcon,
  ShieldCheck,
  Save,
  Check,
  Building,
  Key,
  Radio,
  Sliders,
} from "lucide-react";

export function SettingsView() {
  const [taxRegime, setTaxRegime] = useState("new");
  const [epfoCode, setEpfoCode] = useState("MH/BAN/0042918/000");
  const [esicCap, setEsicCap] = useState("21000");
  const [ptState, setPtState] = useState("Karnataka");
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              SYSTEM CONFIGURATION // COMPLIANCE REGIMES
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Organization &amp; Payroll Engine Settings
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Statutory authorities, EPFO / ESIC portals, Indian Tax Regimes (FY 2026-27), and Biometric API credentials.
          </p>
        </div>

        <button
          type="submit"
          form="settings-form"
          className="h-row-h-dense px-lg bg-primary-container text-on-primary-container hover:bg-primary-container/90 text-label-md font-bold flex items-center gap-xs transition-colors shadow-sm"
        >
          {savedSuccess ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          <span>{savedSuccess ? "Preferences Saved!" : "Save Configuration"}</span>
        </button>
      </div>

      {savedSuccess && (
        <div className="p-sm bg-tertiary-container/30 border border-tertiary text-tertiary font-bold text-caption shadow-sm flex items-center gap-xs">
          <Check className="w-4 h-4" />
          <span>System configuration parameters committed to deterministic ledger.</span>
        </div>
      )}

      <form id="settings-form" onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-xl">
        {/* Card 1: Indian Tax Regime FY 2026-27 */}
        <div className="bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-md">
          <div className="flex items-center gap-xs border-b border-outline-variant/30 pb-xs">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <h3 className="font-headline-sm font-bold text-on-surface">
              Statutory Income Tax Scheme (FY 2026-27)
            </h3>
          </div>

          <div className="space-y-sm">
            <label className="flex items-start gap-sm p-sm bg-surface-container border border-outline-variant/30 cursor-pointer">
              <input
                type="radio"
                name="regime"
                checked={taxRegime === "new"}
                onChange={() => setTaxRegime("new")}
                className="mt-1 accent-primary-container"
              />
              <div>
                <div className="font-bold text-on-surface">New Tax Regime (Section 115BAC) — Default</div>
                <div className="text-caption text-outline">
                  Standard ₹75,000 deduction, revised progressive tax slabs, no exemption verification needed.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-sm p-sm bg-surface-container border border-outline-variant/30 cursor-pointer">
              <input
                type="radio"
                name="regime"
                checked={taxRegime === "old"}
                onChange={() => setTaxRegime("old")}
                className="mt-1 accent-primary-container"
              />
              <div>
                <div className="font-bold text-on-surface">Old Tax Regime (With 80C/80D/HRA Deductions)</div>
                <div className="text-caption text-outline">
                  Requires proof declaration audit for HRA, 80C (₹1.5L), 80D medical and home loans.
                </div>
              </div>
            </label>
          </div>
        </div>

        {/* Card 2: EPFO & ESIC Settings */}
        <div className="bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-md">
          <div className="flex items-center gap-xs border-b border-outline-variant/30 pb-xs">
            <Building className="w-4 h-4 text-tertiary" />
            <h3 className="font-headline-sm font-bold text-on-surface">
              EPFO &amp; ESIC Social Security
            </h3>
          </div>

          <div className="space-y-sm">
            <div className="space-y-xs">
              <label className="text-caption font-caption text-outline uppercase font-semibold">
                EPFO Establishment Code
              </label>
              <input
                type="text"
                value={epfoCode}
                onChange={(e) => setEpfoCode(e.target.value)}
                className="w-full h-row-h-dense bg-surface px-sm text-body-md font-mono-tabular text-on-surface border border-outline-variant/40"
              />
            </div>

            <div className="grid grid-cols-2 gap-sm">
              <div className="space-y-xs">
                <label className="text-caption font-caption text-outline uppercase font-semibold">
                  ESIC Monthly Wage Cap
                </label>
                <input
                  type="text"
                  value={esicCap}
                  onChange={(e) => setEsicCap(e.target.value)}
                  className="w-full h-row-h-dense bg-surface px-sm text-body-md font-mono-tabular text-on-surface border border-outline-variant/40"
                />
              </div>

              <div className="space-y-xs">
                <label className="text-caption font-caption text-outline uppercase font-semibold">
                  State Professional Tax Slab
                </label>
                <select
                  value={ptState}
                  onChange={(e) => setPtState(e.target.value)}
                  className="w-full h-row-h-dense bg-surface px-sm text-body-md text-on-surface border border-outline-variant/40"
                >
                  <option value="Karnataka">Karnataka (₹200/mo)</option>
                  <option value="Maharashtra">Maharashtra (₹200/mo, Feb ₹300)</option>
                  <option value="Telangana">Telangana (₹200/mo)</option>
                  <option value="Tamil Nadu">Tamil Nadu (Semi-Annual)</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Biometric IoT API Sync */}
        <div className="bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-md">
          <div className="flex items-center gap-xs border-b border-outline-variant/30 pb-xs">
            <Radio className="w-4 h-4 text-secondary" />
            <h3 className="font-headline-sm font-bold text-on-surface">
              Biometric Hardware Ingestion Webhook
            </h3>
          </div>

          <div className="space-y-xs">
            <label className="text-caption text-outline uppercase font-semibold">
              Live Ingestion Endpoint (MQTT / Webhook)
            </label>
            <input
              type="text"
              readOnly
              value="https://api.peoplepay360.internal/v1/biometrics/punch-stream"
              className="w-full h-row-h-dense bg-surface px-sm text-caption font-mono-tabular text-primary border border-outline-variant/40"
            />
          </div>

          <div className="text-caption text-outline">
            Hardware encryption key: <span className="font-mono-tabular text-on-surface">ed25519_pk_live_9924a...</span>
          </div>
        </div>

        {/* Card 4: Corporate Entity Profile */}
        <div className="bg-surface-container-low border border-outline-variant/40 p-lg shadow-sm space-y-md">
          <div className="flex items-center gap-xs border-b border-outline-variant/30 pb-xs">
            <Building className="w-4 h-4 text-primary" />
            <h3 className="font-headline-sm font-bold text-on-surface">
              Operating Corporate Entity
            </h3>
          </div>

          <div className="space-y-xs text-caption font-mono-tabular text-on-surface-variant">
            <div>Legal: PEOPLEPAY360 TECHNOLOGIES INDIA PVT. LTD.</div>
            <div>CIN: U72200KA2021PTC148902</div>
            <div>Registered: Electronic City Phase 1, Bengaluru 560100</div>
            <div>Primary Bank: HDFC Bank Corporate CMS</div>
          </div>
        </div>
      </form>
    </div>
  );
}
