"use client";

import React, { useEffect, useState } from "react";
import {
  UserPlus,
  Users,
  Briefcase,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Clock,
  CheckCircle2,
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
import { RecruitmentJobItem, CandidateItem } from "@/types";

export function RecruitmentView() {
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState<RecruitmentJobItem[]>([]);
  const [selectedJob, setSelectedJob] = useState<RecruitmentJobItem | null>(null);
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  // Form states
  const [title, setTitle] = useState("");
  const [dept, setDept] = useState("Engineering");
  const [openings, setOpenings] = useState("1");
  const [type, setType] = useState("FULL_TIME");

  const fetchJobs = async () => {
    setLoading(true);
    try {
      const res = await api.get<RecruitmentJobItem[]>("/recruitment/jobs");
      if (Array.isArray(res)) {
        setJobs(res);
        if (res.length > 0 && !selectedJob) {
          setSelectedJob(res[0]);
          fetchCandidates(res[0].id);
        }
      }
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  const fetchCandidates = async (jobId: string) => {
    try {
      const res = await api.get<CandidateItem[]>(`/recruitment/candidates?job_id=${jobId}`);
      if (Array.isArray(res)) {
        setCandidates(res);
      }
    } catch {
      setCandidates([]);
    }
  };

  useEffect(() => {
    fetchJobs();
  }, []);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.post("/recruitment/jobs", {
        title,
        department: dept,
        openings: parseInt(openings) || 1,
        employment_type: type,
        status: "OPEN",
      });
      setTitle("");
      setCreateOpen(false);
      await fetchJobs();
    } catch (err: any) {
      alert(err?.message || "Failed to post job.");
    } finally {
      setCreating(false);
    }
  };

  const stages = ["APPLIED", "SCREENING", "INTERVIEW", "OFFERED", "HIRED"];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-pp-text">Talent Acquisition &amp; Recruitment</h1>
          <p className="text-sm text-pp-text-secondary">
            Manage open requisitions, candidate pipelines, interview schedules, and hiring decisions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchJobs} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5 text-xs bg-pp-primary text-white hover:bg-pp-primary-dark">
            <Plus className="h-3.5 w-3.5" />
            Post Requisition
          </Button>
        </div>
      </div>

      {/* Grid: Job List and Candidate Board */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Jobs Roster */}
        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-pp-text-muted">
            Open Requisitions ({jobs.length})
          </div>

          <div className="space-y-2">
            {jobs.map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => {
                  setSelectedJob(j);
                  fetchCandidates(j.id);
                }}
                className={`w-full text-left rounded-lg p-3 border transition ${
                  selectedJob?.id === j.id
                    ? "border-blue-500 bg-blue-50/40 dark:bg-blue-950/20"
                    : "border-pp-border-light hover:bg-pp-surface-subtle"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs text-pp-text">{j.title}</span>
                  <span className="rounded bg-blue-100 text-blue-700 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-blue-950/50 dark:text-blue-300">
                    {j.status}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-pp-text-muted">
                  <span>{j.department} · {j.openings} opening(s)</span>
                  <span>{j.candidates_count || 0} applicants</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right 2 Cols: Candidate Pipeline Kanban */}
        <div className="lg:col-span-2 rounded-xl border border-pp-border-light bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-pp-border-light pb-3">
            <div>
              <h2 className="text-base font-semibold text-pp-text">
                Candidate Pipeline: {selectedJob?.title || "All Jobs"}
              </h2>
              <p className="text-xs text-pp-text-muted">
                {selectedJob?.department} · {selectedJob?.employment_type}
              </p>
            </div>
            <span className="rounded bg-pp-surface-subtle px-2.5 py-1 text-xs font-medium text-pp-text-secondary">
              {candidates.length} Candidates Tracked
            </span>
          </div>

          {/* Pipeline Stages */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            {stages.map((st) => {
              const stageCandidates = candidates.filter((c) => c.stage === st);
              return (
                <div key={st} className="rounded-lg bg-pp-surface-subtle p-2.5 space-y-2">
                  <div className="flex items-center justify-between border-b border-pp-border-light pb-1 text-[11px] font-semibold uppercase tracking-wider text-pp-text-muted">
                    <span>{st}</span>
                    <span>({stageCandidates.length})</span>
                  </div>

                  <div className="space-y-2 min-h-[120px]">
                    {stageCandidates.map((c) => (
                      <div key={c.id} className="rounded-md border border-pp-border-light bg-card p-2 text-xs shadow-xs">
                        <div className="font-semibold text-pp-text truncate">{c.full_name}</div>
                        <div className="text-[10px] text-pp-text-muted truncate">{c.email}</div>
                        {c.rating && (
                          <div className="mt-1 text-[10px] text-amber-600 font-medium">
                            Rating: {c.rating}/5
                          </div>
                        )}
                      </div>
                    ))}
                    {stageCandidates.length === 0 && (
                      <div className="py-6 text-center text-[10px] text-pp-text-muted italic">
                        Empty
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Creation Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Post New Job Requisition</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateJob} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs">Job Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Senior Backend Engineer"
                required
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Department</Label>
              <select
                value={dept}
                onChange={(e) => setDept(e.target.value)}
                className="w-full rounded-md border border-pp-border-light bg-background p-2 text-xs"
              >
                <option value="Engineering">Engineering</option>
                <option value="Product">Product</option>
                <option value="HR">HR</option>
                <option value="Finance">Finance</option>
                <option value="Operations">Operations</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Openings</Label>
                <Input
                  type="number"
                  min="1"
                  value={openings}
                  onChange={(e) => setOpenings(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Employment Type</Label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="w-full rounded-md border border-pp-border-light bg-background p-2 text-xs"
                >
                  <option value="FULL_TIME">Full-time</option>
                  <option value="PART_TIME">Part-time</option>
                  <option value="CONTRACT">Contract</option>
                </select>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)} className="text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={creating} className="text-xs bg-pp-primary text-white hover:bg-pp-primary-dark">
                {creating ? "Posting…" : "Create Opening"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
