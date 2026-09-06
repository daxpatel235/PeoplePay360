"use client";

import React, { useEffect, useState } from "react";
import {
  CheckSquare,
  Users,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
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
import { OnboardingTaskItem } from "@/types";

export function OnboardingView() {
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<OnboardingTaskItem[]>([]);
  const [newJoiners, setNewJoiners] = useState<any[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  // Form states
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("IT Setup");
  const [selectedEmpId, setSelectedEmpId] = useState("");

  const fetchData = async () => {
    setLoading(true);
    try {
      const [tasksRes, joinersRes] = await Promise.allSettled([
        api.get<OnboardingTaskItem[]>("/onboarding/checklist"),
        api.get<any[]>("/onboarding/new-joiners"),
      ]);

      if (tasksRes.status === "fulfilled" && Array.isArray(tasksRes.value)) {
        setTasks(tasksRes.value);
      }
      if (joinersRes.status === "fulfilled" && Array.isArray(joinersRes.value)) {
        setNewJoiners(joinersRes.value);
        if (joinersRes.value.length > 0 && !selectedEmpId) {
          setSelectedEmpId(joinersRes.value[0].id);
        }
      }
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleToggleTaskStatus = async (taskId: string, currentStatus: string) => {
    const nextStatus = currentStatus === "COMPLETED" ? "PENDING" : "COMPLETED";
    try {
      await api.patch(`/onboarding/tasks/${taskId}`, { status: nextStatus });
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus as any } : t))
      );
    } catch {
      // Optimistic update fallback
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus as any } : t))
      );
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.post("/onboarding/tasks", {
        employee_id: selectedEmpId || (newJoiners[0]?.id ?? "mock-emp"),
        title,
        category,
        status: "PENDING",
      });
      setTitle("");
      setCreateOpen(false);
      await fetchData();
    } catch (err: any) {
      alert(err?.message || "Failed to add onboarding task.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-pp-text">Employee Onboarding Checklist</h1>
          <p className="text-sm text-pp-text-secondary">
            Track hardware allocation, document signing, team introductions, and training for new joiners.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchData} disabled={loading} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5 text-xs bg-pp-primary text-white hover:bg-pp-primary-dark">
            <Plus className="h-3.5 w-3.5" />
            Add Task
          </Button>
        </div>
      </div>

      {/* Grid: New Joiners and Checklist */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: New Joiners */}
        <div className="rounded-xl border border-pp-border-light bg-card p-4 shadow-sm space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-pp-text-muted">
            Recent Joiners ({newJoiners.length})
          </div>

          <div className="space-y-2">
            {newJoiners.map((emp) => (
              <div key={emp.id} className="rounded-lg border border-pp-border-light p-3 bg-pp-surface-subtle">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-blue-600 font-bold text-xs">
                    {emp.name?.charAt(0) || "E"}
                  </div>
                  <div>
                    <div className="font-semibold text-xs text-pp-text">{emp.name}</div>
                    <div className="text-[10px] text-pp-text-muted">{emp.role} · {emp.department}</div>
                  </div>
                </div>
                <div className="mt-2 text-[10px] text-pp-text-secondary flex justify-between">
                  <span>Joined: {emp.joiningDate || "Sep 2026"}</span>
                  <span className="text-green-600 font-medium">Onboarding</span>
                </div>
              </div>
            ))}
            {newJoiners.length === 0 && (
              <div className="py-4 text-center text-xs text-pp-text-muted">No recent new joiners.</div>
            )}
          </div>
        </div>

        {/* Right 2 Cols: Checklist Tasks */}
        <div className="lg:col-span-2 rounded-xl border border-pp-border-light bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-pp-border-light pb-3">
            <div>
              <h2 className="text-base font-semibold text-pp-text">Onboarding Tasks Queue</h2>
              <p className="text-xs text-pp-text-muted">
                Mark tasks complete as milestones are accomplished.
              </p>
            </div>
            <span className="text-xs text-pp-text-secondary font-medium">
              {tasks.filter((t) => t.status === "COMPLETED").length} of {tasks.length} Completed
            </span>
          </div>

          <div className="divide-y divide-pp-border-light">
            {tasks.map((task) => {
              const isDone = task.status === "COMPLETED";
              return (
                <div key={task.id} className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleTaskStatus(task.id, task.status)}
                      className={`h-5 w-5 rounded border flex items-center justify-center transition ${
                        isDone
                          ? "bg-green-600 border-green-600 text-white"
                          : "border-pp-border hover:border-pp-primary text-transparent"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </button>
                    <div>
                      <div className={`text-xs font-semibold ${isDone ? "line-through text-pp-text-muted" : "text-pp-text"}`}>
                        {task.title}
                      </div>
                      <div className="text-[11px] text-pp-text-muted">
                        Category: {task.category} · Assigned to: {task.employee_name || "New Hire"}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      isDone
                        ? "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-300"
                        : "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                    }`}
                  >
                    {task.status}
                  </span>
                </div>
              );
            })}
            {tasks.length === 0 && (
              <div className="py-8 text-center text-xs text-pp-text-muted">
                No onboarding tasks created yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Creation Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Add Onboarding Checklist Task</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateTask} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs">Task Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Issue Laptop & Security Pass"
                required
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Category</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-pp-border-light bg-background p-2 text-xs"
              >
                <option value="IT Setup">IT Setup</option>
                <option value="HR Documentation">HR Documentation</option>
                <option value="Orientation">Orientation</option>
                <option value="Security">Security &amp; Access</option>
              </select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)} className="text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={creating} className="text-xs bg-pp-primary text-white hover:bg-pp-primary-dark">
                {creating ? "Adding…" : "Add Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
