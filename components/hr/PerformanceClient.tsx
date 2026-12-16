"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import {
  acknowledgePerformanceReviewAction,
  createPerformanceCycleAction,
  submitPerformanceReviewAction,
} from "@/modules/hr/operations/actions";
import type {
  PerformanceCycleRow,
  PerformanceReviewRow,
} from "@/modules/hr/operations/queries";
import type { EmployeeOption } from "@/modules/hr/employees/queries";

interface PerformanceClientProps {
  actorId: string;
  cycles: PerformanceCycleRow[];
  reviews: PerformanceReviewRow[];
  employees: EmployeeOption[];
  canManage: boolean;
}

export function PerformanceClient({
  actorId,
  cycles,
  reviews,
  employees,
  canManage,
}: PerformanceClientProps) {
  const router = useRouter();
  const todayIst = getISTTodayISO();
  const [cycleOpen, setCycleOpen] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [cycleForm, setCycleForm] = React.useState({
    code: "",
    name: "",
    startDate: todayIst,
    endDate: todayIst,
  });

  const [reviewForm, setReviewForm] = React.useState({
    cycleId: cycles[0]?.id ?? "",
    employeeId: employees[0]?.id ?? "",
    goalsSummary: "",
    achievements: "",
    ratingScore: "4.5",
    recommendedIncrementPct: "10",
    reviewerComments: "",
  });

  const handleCreateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await createPerformanceCycleAction({
      ...cycleForm,
      status: "active",
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setCycleOpen(false);
    setCycleForm({ code: "", name: "", startDate: todayIst, endDate: todayIst });
    setFeedback({ type: "ok", text: "Performance appraisal cycle created." });
    router.refresh();
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await submitPerformanceReviewAction({
      ...reviewForm,
      ratingScore: Number(reviewForm.ratingScore),
      recommendedIncrementPct: Number(reviewForm.recommendedIncrementPct || 0),
      status: "submitted",
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setReviewOpen(false);
    setReviewForm((p) => ({
      ...p,
      goalsSummary: "",
      achievements: "",
      reviewerComments: "",
    }));
    setFeedback({ type: "ok", text: "Performance appraisal submitted." });
    router.refresh();
  };

  const handleAcknowledge = async (reviewId: string) => {
    setSaving(true);
    setFeedback(null);
    const res = await acknowledgePerformanceReviewAction(reviewId);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "Review acknowledged." });
    router.refresh();
  };

  const cycleCols: DataTableColumn<PerformanceCycleRow>[] = [
    {
      key: "code",
      header: "Code",
      cell: (row) => <span className="font-mono text-xs font-semibold text-slate-900">{row.code}</span>,
    },
    {
      key: "name",
      header: "Appraisal Cycle",
      cell: (row) => <span className="font-medium text-slate-900">{row.name}</span>,
    },
    {
      key: "dates",
      header: "Window (IST)",
      cell: (row) => (
        <span className="text-xs text-slate-600">
          <DateTimeText value={row.start_date} mode="date" /> → <DateTimeText value={row.end_date} mode="date" />
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
  ];

  const reviewCols: DataTableColumn<PerformanceReviewRow>[] = [
    {
      key: "emp",
      header: "Employee",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.employee_name}</p>
          <p className="text-xs text-slate-500">{row.cycle_name}</p>
        </div>
      ),
    },
    {
      key: "goals",
      header: "Goals & Achievements",
      cell: (row) => (
        <div className="max-w-xs text-xs text-slate-600">
          <p className="font-medium text-slate-800">{row.goals_summary}</p>
          {row.achievements && <p className="mt-0.5 text-slate-500">{row.achievements}</p>}
        </div>
      ),
    },
    {
      key: "rating",
      header: "Rating",
      align: "right",
      cell: (row) => (
        <div>
          <span className="font-semibold text-slate-900">{row.rating_score.toFixed(1)} / 5.0</span>
          <p className="text-xs capitalize text-slate-500">{row.rating_band.replace("_", " ")}</p>
        </div>
      ),
    },
    {
      key: "inc",
      header: "Rec. Increment",
      align: "right",
      cell: (row) => `${row.recommended_increment_pct.toFixed(1)}%`,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "ack",
      header: "Action",
      align: "right",
      cell: (row) =>
        row.status === "submitted" && (row.profile_id === actorId || canManage) ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() => handleAcknowledge(row.id)}
          >
            <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            Acknowledge
          </Button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Appraisals"
        description="Manage appraisal cycles, KPI/goal reviews, performance ratings, and recommended salary increments."
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setCycleOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                New Cycle
              </Button>
              <Button
                type="button"
                disabled={cycles.length === 0 || employees.length === 0}
                onClick={() => setReviewOpen(true)}
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Submit Review
              </Button>
            </div>
          ) : null
        }
      />

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          aria-live="polite"
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <DataTable caption="Appraisal cycles" columns={cycleCols} rows={cycles} rowKey={(r) => r.id} />

      <DataTable
        caption="Employee performance evaluations"
        columns={reviewCols}
        rows={reviews}
        rowKey={(r) => r.id}
        emptyMessage="No performance evaluations recorded yet."
      />

      <ModalDialog
        open={cycleOpen}
        onClose={() => setCycleOpen(false)}
        title="Create Appraisal Cycle"
      >
        <form onSubmit={handleCreateCycle} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="cyc-code" className="text-sm font-medium text-slate-700">
                Code
              </label>
              <Input
                id="cyc-code"
                required
                placeholder="CY2027-H1"
                value={cycleForm.code}
                onChange={(e) => setCycleForm((p) => ({ ...p, code: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cyc-name" className="text-sm font-medium text-slate-700">
                Cycle Name
              </label>
              <Input
                id="cyc-name"
                required
                placeholder="H1 2027 Appraisal"
                value={cycleForm.name}
                onChange={(e) => setCycleForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="cyc-start" className="text-sm font-medium text-slate-700">
                Start Date
              </label>
              <Input
                id="cyc-start"
                type="date"
                required
                value={cycleForm.startDate}
                onChange={(e) => setCycleForm((p) => ({ ...p, startDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cyc-end" className="text-sm font-medium text-slate-700">
                End Date
              </label>
              <Input
                id="cyc-end"
                type="date"
                required
                value={cycleForm.endDate}
                onChange={(e) => setCycleForm((p) => ({ ...p, endDate: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCycleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Cycle"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Submit Employee Performance Review"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmitReview} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="rev-cyc" className="text-sm font-medium text-slate-700">
                Appraisal Cycle
              </label>
              <select
                id="rev-cyc"
                required
                value={reviewForm.cycleId}
                onChange={(e) => setReviewForm((p) => ({ ...p, cycleId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rev-emp" className="text-sm font-medium text-slate-700">
                Employee
              </label>
              <select
                id="rev-emp"
                required
                value={reviewForm.employeeId}
                onChange={(e) => setReviewForm((p) => ({ ...p, employeeId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.employee_code})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rev-goals" className="text-sm font-medium text-slate-700">
              Goals & KRA Summary
            </label>
            <Input
              id="rev-goals"
              required
              placeholder="e.g. Batch placement & student retention targets"
              value={reviewForm.goalsSummary}
              onChange={(e) => setReviewForm((p) => ({ ...p, goalsSummary: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rev-ach" className="text-sm font-medium text-slate-700">
              Key Achievements
            </label>
            <Input
              id="rev-ach"
              placeholder="Highlights from appraisal window"
              value={reviewForm.achievements}
              onChange={(e) => setReviewForm((p) => ({ ...p, achievements: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="rev-score" className="text-sm font-medium text-slate-700">
                Rating Score (1.0 – 5.0)
              </label>
              <Input
                id="rev-score"
                type="number"
                min={1}
                max={5}
                step="0.1"
                required
                value={reviewForm.ratingScore}
                onChange={(e) => setReviewForm((p) => ({ ...p, ratingScore: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rev-inc" className="text-sm font-medium text-slate-700">
                Recommended Increment (%)
              </label>
              <Input
                id="rev-inc"
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={reviewForm.recommendedIncrementPct}
                onChange={(e) =>
                  setReviewForm((p) => ({ ...p, recommendedIncrementPct: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReviewOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Submitting..." : "Submit Review"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
