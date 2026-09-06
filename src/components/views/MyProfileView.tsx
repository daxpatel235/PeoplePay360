"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Mail, Building2, Briefcase, Calendar, UserCog } from "lucide-react";
import { PageShell, PageHeader, Section, StatusBadge } from "@/components/erp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api";
import { toast } from "sonner";

interface EmployeeRead {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  department: string;
  job_position: string;
  hire_date: string;
  status: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  avatar_url: string | null;
}

interface ManagerInfo {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On Leave",
  INACTIVE: "Inactive",
  TERMINATED: "Terminated",
};

const ROLE_LABEL: Record<string, string> = {
  ADMIN: "Admin",
  HR_PAYROLL_MANAGER: "HR Payroll Manager",
  HR_MANAGER: "HR Manager",
  HR_PAYROLL_USER: "HR Payroll User",
};

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function MyProfileView() {
  const [employee, setEmployee] = useState<EmployeeRead | null>(null);
  const [manager, setManager] = useState<ManagerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    phone: "",
    date_of_birth: "",
    gender: "",
    address: "",
    city: "",
    state: "",
    country: "",
    postal_code: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [emp, mgr] = await Promise.all([
        api.get<EmployeeRead>("/me/employee"),
        api.get<ManagerInfo | null>("/me/manager"),
      ]);
      setEmployee(emp);
      setManager(mgr);
      setForm({
        phone: emp.phone ?? "",
        date_of_birth: emp.date_of_birth ?? "",
        gender: emp.gender ?? "",
        address: emp.address ?? "",
        city: emp.city ?? "",
        state: emp.state ?? "",
        country: emp.country ?? "",
        postal_code: emp.postal_code ?? "",
      });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load your profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.patch<EmployeeRead>("/me/employee", {
        phone: form.phone || undefined,
        date_of_birth: form.date_of_birth || undefined,
        gender: form.gender || undefined,
        address: form.address || undefined,
        city: form.city || undefined,
        state: form.state || undefined,
        country: form.country || undefined,
        postal_code: form.postal_code || undefined,
      });
      setEmployee(updated);
      toast.success("Profile updated.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <PageShell>
        <div className="flex h-64 items-center justify-center t-secondary text-pp-text-secondary">
          Loading your profile…
        </div>
      </PageShell>
    );
  }

  if (!employee) {
    return (
      <PageShell>
        <div className="flex h-64 items-center justify-center t-secondary text-pp-text-secondary">
          No employee record is linked to your account yet. Ask your HR Payroll Manager to link one.
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        title="My Profile"
        description="Your own employee record. Contact and personal details are yours to keep current; employment details are managed by HR."
      />

      <section className="flex flex-col gap-4 rounded-lg border border-pp-border-light bg-card p-4 sm:flex-row sm:items-center">
        {employee.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={employee.avatar_url}
            alt=""
            className="h-16 w-16 shrink-0 rounded-full border border-pp-border-light object-cover"
          />
        ) : (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-pp-primary-light text-headline-md font-semibold text-pp-primary">
            {initials(employee.full_name)}
          </div>
        )}
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="t-section-title text-pp-text">{employee.full_name}</span>
            <span className="rounded bg-surface-container-low px-1.5 py-0.5 t-meta font-medium text-pp-text-secondary num">
              {employee.employee_code}
            </span>
            <StatusBadge status={STATUS_LABEL[employee.status] ?? employee.status} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 t-secondary text-pp-text-secondary">
            <span className="inline-flex items-center gap-1">
              <Briefcase className="h-3.5 w-3.5 text-pp-text-muted" />
              {employee.job_position}
            </span>
            <span className="inline-flex items-center gap-1">
              <Building2 className="h-3.5 w-3.5 text-pp-text-muted" />
              {employee.department}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-pp-text-muted" />
              Joined {formatDate(employee.hire_date)}
            </span>
          </div>
        </div>
      </section>

      {manager && (
        <Section title="Your HR Payroll Manager">
          <div className="flex items-center gap-3 rounded-lg border border-pp-border-light bg-card p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pp-primary-light text-pp-primary">
              <UserCog className="h-5 w-5" />
            </div>
            <div>
              <div className="t-body font-medium text-pp-text">{manager.full_name}</div>
              <div className="t-meta text-pp-text-muted">
                {ROLE_LABEL[manager.role] ?? manager.role} · {manager.email}
              </div>
            </div>
          </div>
        </Section>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section title="Contact (read-only)">
          <div className="space-y-2.5 rounded-lg border border-pp-border-light bg-card p-4 t-secondary">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-pp-text-secondary">
                <Mail className="h-3.5 w-3.5 text-pp-text-muted" /> Work Email
              </span>
              <span className="font-medium text-pp-text">{employee.email}</span>
            </div>
          </div>
        </Section>

        <Section
          title="Editable Details"
          actions={
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save Changes"}
            </Button>
          }
        >
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-pp-border-light bg-card p-4 sm:grid-cols-2">
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91 98200 00000"
              />
            </Field>
            <Field label="Date of Birth">
              <Input
                type="date"
                value={form.date_of_birth}
                onChange={(e) => setForm((f) => ({ ...f, date_of_birth: e.target.value }))}
              />
            </Field>
            <Field label="Gender">
              <Input
                value={form.gender}
                onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
                placeholder="e.g. Female"
              />
            </Field>
            <Field label="Address">
              <Input
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              />
            </Field>
            <Field label="City">
              <Input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              />
            </Field>
            <Field label="State">
              <Input
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
              />
            </Field>
            <Field label="Country">
              <Input
                value={form.country}
                onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
              />
            </Field>
            <Field label="Postal Code">
              <Input
                value={form.postal_code}
                onChange={(e) => setForm((f) => ({ ...f, postal_code: e.target.value }))}
              />
            </Field>
          </div>
        </Section>
      </div>
    </PageShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="t-label text-pp-text">{label}</Label>
      {children}
    </div>
  );
}
