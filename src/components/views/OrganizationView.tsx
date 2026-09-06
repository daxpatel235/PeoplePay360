"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  Briefcase,
  MapPin,
  Plus,
  Search,
  Users,
  RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { DepartmentItem, DesignationItem, LocationItem } from "@/types";

export function OrganizationView({ initialTab = "departments" }: { initialTab?: "departments" | "designations" | "locations" }) {
  const [activeTab, setActiveTab] = useState<"departments" | "designations" | "locations">(initialTab);
  const [loading, setLoading] = useState(true);

  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [designations, setDesignations] = useState<DesignationItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);

  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  // Form states
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [desc, setDesc] = useState("");

  const fetchData = async () => {
    setLoading(true);
    try {
      const [deptRes, desigRes, locRes] = await Promise.allSettled([
        api.get<DepartmentItem[]>("/organization/departments"),
        api.get<DesignationItem[]>("/organization/designations"),
        api.get<LocationItem[]>("/organization/locations"),
      ]);

      if (deptRes.status === "fulfilled" && Array.isArray(deptRes.value)) {
        setDepartments(deptRes.value);
      }
      if (desigRes.status === "fulfilled" && Array.isArray(desigRes.value)) {
        setDesignations(desigRes.value);
      }
      if (locRes.status === "fulfilled" && Array.isArray(locRes.value)) {
        setLocations(locRes.value);
      }
    } catch {
      // Fallback kept
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      if (activeTab === "departments") {
        await api.post("/organization/departments", { name, code, description: desc });
      } else if (activeTab === "designations") {
        await api.post("/organization/designations", { title: name, code, level: "Mid" });
      } else {
        await api.post("/organization/locations", { name, code, country: "India", city: desc });
      }
      setName("");
      setCode("");
      setDesc("");
      setCreateOpen(false);
      await fetchData();
    } catch (err: any) {
      alert(err?.message || "Failed to create entity.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-pp-text">Organization Structure</h1>
          <p className="text-sm text-pp-text-secondary">
            Manage enterprise entities, departments, designations, and corporate locations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchData} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5 text-xs bg-pp-primary text-white hover:bg-pp-primary-dark">
            <Plus className="h-3.5 w-3.5" />
            Add {activeTab === "departments" ? "Department" : activeTab === "designations" ? "Designation" : "Location"}
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-pp-border-light gap-4">
        <button
          onClick={() => setActiveTab("departments")}
          className={`pb-2.5 text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 border-b-2 transition ${
            activeTab === "departments"
              ? "border-pp-primary text-pp-primary"
              : "border-transparent text-pp-text-muted hover:text-pp-text"
          }`}
        >
          <Building2 className="h-4 w-4" />
          Departments ({departments.length})
        </button>
        <button
          onClick={() => setActiveTab("designations")}
          className={`pb-2.5 text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 border-b-2 transition ${
            activeTab === "designations"
              ? "border-pp-primary text-pp-primary"
              : "border-transparent text-pp-text-muted hover:text-pp-text"
          }`}
        >
          <Briefcase className="h-4 w-4" />
          Designations ({designations.length})
        </button>
        <button
          onClick={() => setActiveTab("locations")}
          className={`pb-2.5 text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 border-b-2 transition ${
            activeTab === "locations"
              ? "border-pp-primary text-pp-primary"
              : "border-transparent text-pp-text-muted hover:text-pp-text"
          }`}
        >
          <MapPin className="h-4 w-4" />
          Locations ({locations.length})
        </button>
      </div>

      {/* Grid of Items */}
      {activeTab === "departments" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {departments.map((dept) => (
            <div key={dept.id} className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-pp-text text-base">{dept.name}</span>
                <span className="rounded bg-pp-primary-light px-2 py-0.5 text-[11px] font-semibold text-pp-primary">
                  {dept.code}
                </span>
              </div>
              <p className="mt-1 text-xs text-pp-text-muted line-clamp-2">
                {dept.description || "Core organizational functional department."}
              </p>
              <div className="mt-4 pt-3 border-t border-pp-border-light flex items-center justify-between text-xs text-pp-text-secondary">
                <span className="flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 text-pp-text-muted" />
                  {dept.employee_count} Assigned Employees
                </span>
                <span>Manager: {dept.manager_name || "Assigned"}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === "designations" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {designations.map((desig) => (
            <div key={desig.id} className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm">
              <div className="text-xs font-semibold text-pp-text truncate">{desig.title}</div>
              <div className="text-[11px] text-pp-text-muted mt-0.5">Code: {desig.code}</div>
              <div className="mt-3 pt-2 border-t border-pp-border-light flex items-center justify-between text-[11px] text-pp-text-secondary">
                <span>{desig.department_name || "General"}</span>
                <span>{desig.employee_count} Staff</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === "locations" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {locations.map((loc) => (
            <div key={loc.id} className="rounded-xl border border-pp-border-light bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-pp-text text-base">{loc.name}</span>
                {loc.is_headquarters && (
                  <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                    HQ
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs text-pp-text-muted">
                {loc.city ? `${loc.city}, ` : ""}{loc.country}
              </div>
              <div className="mt-4 pt-3 border-t border-pp-border-light flex items-center justify-between text-xs text-pp-text-secondary">
                <span>Code: {loc.code}</span>
                <span>{loc.employee_count} Employees</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Creation Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Add New {activeTab === "departments" ? "Department" : activeTab === "designations" ? "Designation" : "Location"}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs">
                {activeTab === "designations" ? "Title" : "Name"}
              </Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={activeTab === "departments" ? "e.g. Legal & Compliance" : activeTab === "designations" ? "e.g. Senior Tech Lead" : "e.g. Mumbai Office"}
                required
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Code</Label>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. LGL, STL, MUM"
                required
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">
                {activeTab === "locations" ? "City" : "Description"}
              </Label>
              <Input
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder={activeTab === "locations" ? "e.g. Mumbai" : "Brief description"}
                className="h-8 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)} className="text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={creating} className="text-xs bg-pp-primary text-white hover:bg-pp-primary-dark">
                {creating ? "Creating…" : "Save Entity"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
