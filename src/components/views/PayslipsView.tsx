"use client";

import React, { useState } from "react";
import {
  Printer,
  Download,
  Search,
  Eye,
  X,
  ShieldCheck,
  CheckCircle2,
  Receipt,
  Building,
  QrCode,
} from "lucide-react";
import { INITIAL_EMPLOYEES } from "@/data/mock-data";
import { Employee } from "@/types";
import { formatINR } from "@/lib/utils";
import { Logo } from "@/components/brand/Logo";

interface PayslipsViewProps {
  selectedEmployeeForSlip?: Employee | null;
}

export function PayslipsView({ selectedEmployeeForSlip }: PayslipsViewProps) {
  const [employees] = useState<Employee[]>(INITIAL_EMPLOYEES);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSlipEmployee, setActiveSlipEmployee] = useState<Employee | null>(
    selectedEmployeeForSlip || employees[0]
  );
  const [isModalOpen, setIsModalOpen] = useState(!!selectedEmployeeForSlip);

  const filteredEmployees = employees.filter(
    (emp) =>
      emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.department.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleOpenSlip = (emp: Employee) => {
    setActiveSlipEmployee(emp);
    setIsModalOpen(true);
  };

  const currentEmp = activeSlipEmployee || employees[0];
  const basic = currentEmp.baseWage;
  const hra = Math.round(basic * 0.25);
  const tra = 3000;
  const spec = Math.round(basic * 0.15);
  const gross = basic + hra + tra + spec;

  let pf = Math.round(basic * 0.12);
  if (pf > 2000) pf = 2000;
  const pt = 200;
  let tds = 0;
  if (gross > 50000) {
    tds = Math.round((gross - 50000) * 0.2 + 2200);
  } else if (gross > 35000) {
    tds = Math.round((gross - 35000) * 0.1 + 500);
  }
  const deductions = pf + pt + tds;
  const netPay = gross - deductions;

  return (
    <div className="flex flex-col w-full p-2xl gap-2xl font-body-md text-on-surface animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-lg bg-surface-container-low p-lg border border-outline-variant/40 shadow-sm">
        <div className="space-y-xs">
          <div className="flex items-center gap-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
            <span className="text-caption font-caption text-primary uppercase font-mono-tabular font-bold tracking-wider">
              PAYSLIP REPOSITORY // CYCLE: SEP 2026
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Payslips Archive &amp; Generation
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Official verifiable salary disbursement slips with statutory tax breakdowns and Form 16 reconciliation tags.
          </p>
        </div>

        <div className="relative w-72">
          <Search className="w-4 h-4 absolute left-sm top-1/2 -translate-y-1/2 text-outline" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search employee or slip ID..."
            className="h-row-h-dense w-full bg-surface pl-8 pr-sm text-body-md font-body-md text-on-surface border border-outline-variant/40 focus:outline-none"
          />
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-surface-container-low border border-outline-variant/40 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left font-body-md text-body-md border-collapse">
            <thead>
              <tr className="h-row-h-dense bg-surface-container-lowest text-outline font-caption text-caption uppercase tracking-wider font-semibold">
                <th className="px-md">Slip Reference</th>
                <th className="px-md">Employee / Role</th>
                <th className="px-md">Department</th>
                <th className="px-md text-right">Gross Salary</th>
                <th className="px-md text-right">Deductions</th>
                <th className="px-md text-right">Net Take-Home</th>
                <th className="px-md text-center">Disbursement</th>
                <th className="px-md text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-none bg-surface-container-low">
              {filteredEmployees.map((emp) => {
                const b = emp.baseWage;
                const g = b + Math.round(b * 0.25) + 3000 + Math.round(b * 0.15);
                const p = Math.min(2000, Math.round(b * 0.12));
                const t = g > 50000 ? Math.round((g - 50000) * 0.2 + 2200) : 500;
                const d = p + 200 + t;
                const n = g - d;
                return (
                  <tr
                    key={emp.id}
                    className="h-row-h-default hover:bg-surface-container transition-colors border-b border-outline-variant/10"
                  >
                    <td className="px-md font-mono-tabular text-caption font-bold text-primary">
                      PS-202609-{emp.id.replace("EMP-", "")}
                    </td>
                    <td className="px-md py-xs">
                      <div className="flex items-center gap-sm">
                        <img
                          src={emp.avatar}
                          alt={emp.name}
                          className="w-7 h-7 object-cover grayscale shrink-0"
                        />
                        <div>
                          <div className="font-bold text-on-surface">{emp.name}</div>
                          <div className="text-caption text-outline">{emp.role}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-md">
                      <span className="px-xs py-0.5 bg-surface-container text-caption text-on-surface uppercase font-mono-tabular">
                        {emp.department}
                      </span>
                    </td>
                    <td className="px-md text-right font-mono-tabular text-on-surface tabular-nums">
                      {formatINR(g)}
                    </td>
                    <td className="px-md text-right font-mono-tabular text-error tabular-nums">
                      -{formatINR(d)}
                    </td>
                    <td className="px-md text-right font-mono-tabular text-tertiary font-bold tabular-nums">
                      {formatINR(n)}
                    </td>
                    <td className="px-md text-center">
                      <span className="px-1.5 py-0.5 bg-tertiary-container/30 text-tertiary text-[10px] uppercase font-bold font-mono-tabular">
                        PAID // 30 SEP
                      </span>
                    </td>
                    <td className="px-md text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenSlip(emp)}
                        className="h-7 px-sm bg-surface-container hover:bg-surface-container-high text-primary hover:text-on-surface text-caption font-bold flex items-center gap-1 ml-auto transition-colors border border-outline-variant/40"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Slip</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable High-Fidelity Salary Slip Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-surface-container-low border border-outline-variant shadow-2xl p-xl flex flex-col gap-lg my-8 animate-in zoom-in-95 duration-150">
            {/* Modal Controls Top Bar */}
            <div className="flex items-center justify-between border-b border-outline-variant/30 pb-sm no-print">
              <div className="flex items-center gap-xs">
                <Receipt className="w-5 h-5 text-primary" />
                <span className="font-headline-sm font-bold text-on-surface">
                  Payslip Preview: {currentEmp.name} (Sep 2026)
                </span>
              </div>
              <div className="flex items-center gap-xs">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-row-h-dense px-md bg-primary-container hover:bg-primary-container/90 text-on-primary-container text-label-md font-bold flex items-center gap-xs shadow-sm"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Slip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="w-8 h-8 flex items-center justify-center bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Paper Document Container */}
            <div className="bg-surface-container-lowest p-xl border border-outline-variant/40 text-on-surface space-y-md font-body-md print-container">
              {/* Slip Header */}
              <div className="flex items-start justify-between border-b border-outline-variant/40 pb-md">
                <div className="space-y-xs">
                  <Logo size="md" />
                  <div className="text-body-md font-bold text-on-surface mt-1">
                    PEOPLEPAY360 TECHNOLOGIES INDIA PVT. LTD.
                  </div>
                  <div className="text-caption text-outline">
                    Plot 18B, Electronic City Phase 1, Hosur Road, Bengaluru, Karnataka 560100
                  </div>
                  <div className="text-caption text-outline">
                    CIN: U72200KA2021PTC148902 • PAN: AABCP9921K • TAN: BLRP10291D
                  </div>
                </div>

                <div className="text-right space-y-xs">
                  <div className="px-2 py-0.5 bg-primary-container/20 text-primary font-mono-tabular font-bold text-caption uppercase">
                    CONFIDENTIAL PAYSLIP
                  </div>
                  <div className="font-mono-tabular text-body-md font-bold text-on-surface">
                    MONTH: SEPTEMBER 2026
                  </div>
                  <div className="text-caption text-outline font-mono-tabular">
                    Ref: PS-202609-{currentEmp.id.replace("EMP-", "")}
                  </div>
                </div>
              </div>

              {/* Employee Meta Grid (4-col) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-md p-md bg-surface-container-low border border-outline-variant/30 text-caption">
                <div>
                  <span className="text-outline uppercase block font-semibold">Employee ID</span>
                  <span className="font-mono-tabular font-bold text-primary">{currentEmp.id}</span>
                </div>
                <div>
                  <span className="text-outline uppercase block font-semibold">Employee Name</span>
                  <span className="font-bold text-on-surface">{currentEmp.name}</span>
                </div>
                <div>
                  <span className="text-outline uppercase block font-semibold">Designation</span>
                  <span className="text-on-surface">{currentEmp.role}</span>
                </div>
                <div>
                  <span className="text-outline uppercase block font-semibold">Department</span>
                  <span className="text-on-surface">{currentEmp.department}</span>
                </div>

                <div>
                  <span className="text-outline uppercase block font-semibold">Joining Date</span>
                  <span className="font-mono-tabular text-on-surface">{currentEmp.joiningDate}</span>
                </div>
                <div>
                  <span className="text-outline uppercase block font-semibold">Income Tax PAN</span>
                  <span className="font-mono-tabular font-bold text-on-surface">{currentEmp.pan}</span>
                </div>
                <div>
                  <span className="text-outline uppercase block font-semibold">Bank &amp; Account</span>
                  <span className="font-mono-tabular text-on-surface">{currentEmp.bankAccount}</span>
                </div>
                <div>
                  <span className="text-outline uppercase block font-semibold">Bank IFSC</span>
                  <span className="font-mono-tabular text-on-surface">{currentEmp.ifsc}</span>
                </div>
              </div>

              {/* Attendance & Days Summary */}
              <div className="grid grid-cols-4 gap-sm text-center p-sm bg-surface-container text-caption font-mono-tabular border border-outline-variant/20">
                <div>
                  <div className="text-outline uppercase text-[10px]">Total Days</div>
                  <div className="font-bold text-on-surface">30</div>
                </div>
                <div>
                  <div className="text-outline uppercase text-[10px]">Payable Days</div>
                  <div className="font-bold text-tertiary">30</div>
                </div>
                <div>
                  <div className="text-outline uppercase text-[10px]">Present Days</div>
                  <div className="font-bold text-on-surface">21</div>
                </div>
                <div>
                  <div className="text-outline uppercase text-[10px]">Loss of Pay</div>
                  <div className="font-bold text-outline">0</div>
                </div>
              </div>

              {/* Dual Column: Earnings vs Deductions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-md">
                {/* Earnings Column */}
                <div className="border border-outline-variant/30">
                  <div className="p-xs bg-surface-container font-caption font-bold text-tertiary uppercase flex justify-between">
                    <span>Earnings</span>
                    <span>Amount (INR)</span>
                  </div>
                  <div className="p-sm space-y-xs font-mono-tabular text-caption">
                    <div className="flex justify-between py-1 border-b border-outline-variant/20">
                      <span>Basic Salary</span>
                      <span>{formatINR(basic)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-outline-variant/20">
                      <span>House Rent Allowance (HRA)</span>
                      <span>{formatINR(hra)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-outline-variant/20">
                      <span>Transport Allowance</span>
                      <span>{formatINR(tra)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-outline-variant/20">
                      <span>Special Allowance</span>
                      <span>{formatINR(spec)}</span>
                    </div>
                  </div>
                  <div className="p-xs bg-surface-container font-mono-tabular font-bold flex justify-between text-body-md text-on-surface border-t border-outline-variant/30">
                    <span>Total Gross Earnings</span>
                    <span className="text-tertiary">{formatINR(gross)}</span>
                  </div>
                </div>

                {/* Deductions Column */}
                <div className="border border-outline-variant/30">
                  <div className="p-xs bg-surface-container font-caption font-bold text-error uppercase flex justify-between">
                    <span>Deductions</span>
                    <span>Amount (INR)</span>
                  </div>
                  <div className="p-sm space-y-xs font-mono-tabular text-caption">
                    <div className="flex justify-between py-1 border-b border-outline-variant/20">
                      <span>Provident Fund (EPF)</span>
                      <span>{formatINR(pf)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-outline-variant/20">
                      <span>Professional Tax (PT)</span>
                      <span>{formatINR(pt)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-outline-variant/20">
                      <span>Income Tax (TDS)</span>
                      <span>{formatINR(tds)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-outline-variant/20 text-outline">
                      <span>Voluntary Deductions</span>
                      <span>₹0</span>
                    </div>
                  </div>
                  <div className="p-xs bg-surface-container font-mono-tabular font-bold flex justify-between text-body-md text-on-surface border-t border-outline-variant/30">
                    <span>Total Deductions</span>
                    <span className="text-error">-{formatINR(deductions)}</span>
                  </div>
                </div>
              </div>

              {/* Net Payable Highlight Banner */}
              <div className="p-md bg-surface-container-high border border-primary/40 flex flex-col sm:flex-row sm:items-center justify-between gap-md">
                <div>
                  <div className="text-caption font-caption text-outline uppercase font-semibold">
                    Net Take-Home Pay (Disbursed to Bank)
                  </div>
                  <div className="font-display text-headline-lg font-bold text-primary font-mono-metric">
                    {formatINR(netPay)}
                  </div>
                  <div className="text-caption text-on-surface-variant italic">
                    Amount in words: Fifty-Two Thousand Eight Hundred Rupees Only
                  </div>
                </div>

                {/* QR Code Verification Simulation */}
                <div className="flex items-center gap-sm p-sm bg-surface-container-lowest border border-outline-variant/30 shrink-0">
                  <QrCode className="w-12 h-12 text-primary" />
                  <div className="text-[10px] font-mono-tabular text-outline space-y-0.5">
                    <div className="text-tertiary font-bold flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> VERIFIED
                    </div>
                    <div>SHA-256: 9e4f2...81b</div>
                    <div>EPFO / ITD Reg: 2026-09</div>
                  </div>
                </div>
              </div>

              {/* Legal Disclaimer & Authorized Signatory */}
              <div className="pt-md border-t border-outline-variant/30 flex flex-col sm:flex-row justify-between items-end text-caption text-outline">
                <div className="max-w-md text-[11px] leading-relaxed">
                  Note: This payslip is computer generated under PeoplePay360 ERP v4.12.0 and requires no physical signature. For queries regarding Form 16 or tax declarations, please contact hr@company.com.
                </div>
                <div className="text-right mt-sm sm:mt-0">
                  <div className="font-mono-tabular text-on-surface font-bold">
                    Sunita Sharma
                  </div>
                  <div className="text-[10px] text-outline uppercase">
                    Authorized Signatory • Head of People Operations
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
