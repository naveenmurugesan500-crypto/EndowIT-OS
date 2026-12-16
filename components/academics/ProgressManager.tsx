"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Award, CheckCircle2, Layers } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import type { BatchOption } from "@/modules/academics/batches/queries";
import {
  fetchEnrollmentModulesAction,
  issueStudentCertificateAction,
  toggleModuleProgressAction,
} from "@/modules/academics/progress/actions";
import type {
  ModuleProgressChecklistItem,
  StudentProgressRow,
} from "@/modules/academics/progress/queries";

interface ProgressManagerProps {
  rows: StudentProgressRow[];
  summary: {
    totalEnrollments: number;
    avgAttendancePct: number;
    eligibleCount: number;
    certifiedCount: number;
  };
  batches: BatchOption[];
  search: string;
  batchFilter: string;
  eligibilityFilter: string;
  canEditModules: boolean;
  canIssueCertificate: boolean;
}

export function ProgressManager({
  rows,
  summary,
  batches,
  search,
  batchFilter,
  eligibilityFilter,
  canEditModules,
  canIssueCertificate,
}: ProgressManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [checklistRow, setChecklistRow] = React.useState<StudentProgressRow | null>(null);
  const [checklistCourse, setChecklistCourse] = React.useState("");
  const [checklistItems, setChecklistItems] = React.useState<ModuleProgressChecklistItem[]>([]);
  const [checklistLoading, setChecklistLoading] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const pushQuery = React.useCallback(
    (updates: Record<string, string | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (!v || v === "all") next.delete(k);
        else next.set(k, v);
      }
      router.push(`${pathname}?${next.toString()}`);
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== search) {
        pushQuery({ search: searchInput });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search, pushQuery]);

  const openChecklistModal = async (row: StudentProgressRow) => {
    setChecklistRow(row);
    setChecklistLoading(true);
    const res = await fetchEnrollmentModulesAction(row.enrollment_id);
    setChecklistLoading(false);
    if (!res.ok) {
      setChecklistRow(null);
      setFeedback({ type: "err", message: res.error });
      return;
    }
    setChecklistCourse(res.data.courseTitle);
    setChecklistItems(res.data.modules);
  };

  const handleToggleModule = async (item: ModuleProgressChecklistItem) => {
    if (!checklistRow) return;
    setBusyId(item.course_module_id);
    const nextState = !item.is_completed;
    const res = await toggleModuleProgressAction({
      enrollmentId: checklistRow.enrollment_id,
      courseModuleId: item.course_module_id,
      isCompleted: nextState,
    });
    setBusyId(null);

    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }

    setChecklistItems((prev) =>
      prev.map((m) =>
        m.course_module_id === item.course_module_id ? { ...m, is_completed: nextState } : m
      )
    );
    router.refresh();
  };

  const handleIssueCertificate = async (row: StudentProgressRow) => {
    setBusyId(row.enrollment_id);
    setFeedback(null);
    const res = await issueStudentCertificateAction({ enrollmentId: row.enrollment_id });
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }
    setFeedback({
      type: "ok",
      message: `Certificate ${res.data.certificateNumber} issued to ${row.student_name}.`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<StudentProgressRow>[] = [
    {
      key: "student",
      header: "Student",
      cell: (row) => (
        <div>
          <Link
            href={`/students/${row.student_id}`}
            className="font-mono text-xs font-semibold text-blue-600 hover:underline"
          >
            {row.student_code}
          </Link>
          <div className="font-semibold text-slate-900">{row.student_name}</div>
          <div className="text-xs text-slate-500">
            {row.course_title} • {row.batch_code}
          </div>
        </div>
      ),
    },
    {
      key: "attendance",
      header: "Attendance %",
      cell: (row) => (
        <div className="text-xs">
          <span
            className={
              row.attendance_pct >= 75
                ? "font-bold text-emerald-700"
                : "font-bold text-amber-700"
            }
          >
            {row.attendance_pct}%
          </span>
          <div className="text-slate-500">
            {row.attendance_present_count}/{row.attendance_marked_count} sessions
          </div>
        </div>
      ),
    },
    {
      key: "modules",
      header: "Modules",
      cell: (row) => (
        <div className="text-xs">
          <span className="font-semibold text-slate-900">
            {row.completed_modules}/{row.total_modules} ({row.module_completion_pct}%)
          </span>
        </div>
      ),
    },
    {
      key: "assessment",
      header: "Assessment Avg",
      cell: (row) => (
        <span
          className={
            row.assessment_avg_pct >= 50
              ? "font-semibold text-emerald-700"
              : "font-semibold text-slate-700"
          }
        >
          {row.assessment_avg_pct}%
        </span>
      ),
    },
    {
      key: "eligibility",
      header: "Certification Status",
      cell: (row) =>
        row.has_certificate ? (
          <div>
            <StatusBadge status="issued" />
            <div className="mt-0.5 font-mono text-[11px] text-slate-600">
              {row.certificate_number}
              {row.certificate_issued_on ? (
                <>
                  {" "}
                  (<DateTimeText value={row.certificate_issued_on} />)
                </>
              ) : null}
            </div>
          </div>
        ) : row.eligible_for_certificate ? (
          <StatusBadge status="active" label="Eligible" />
        ) : (
          <div className="text-xs text-slate-500">{row.eligibility_reasons.join(" • ")}</div>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={() => openChecklistModal(row)}>
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Modules
          </Button>
          {canIssueCertificate && row.eligible_for_certificate && !row.has_certificate ? (
            <Button
              type="button"
              size="sm"
              disabled={busyId === row.enrollment_id}
              onClick={() => handleIssueCertificate(row)}
            >
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              Issue Cert
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Tracked Learners</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-900">
            {summary.totalEnrollments}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Average Attendance</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-blue-700">
            {summary.avgAttendancePct}%
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">
              Ready for Certificate
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-amber-700">
            {summary.eligibleCount}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Certificates Issued</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-700">
            {summary.certifiedCount}
          </CardContent>
        </Card>
      </div>

      <p className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-2 text-xs text-blue-800">
        Certification Eligibility Criteria: Active/Completed enrollment, <strong>≥ 75% attendance</strong>,{" "}
        <strong>100% syllabus modules completed</strong>, and <strong>≥ 50% assessment average</strong>.
      </p>

      {feedback ? (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={
            feedback.type === "err"
              ? "rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          }
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label="Filter progress by batch"
          value={batchFilter}
          onChange={(e) => pushQuery({ batchId: e.target.value })}
          className="w-52"
        >
          <option value="all">All Batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code} — {b.name}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filter progress by certification state"
          value={eligibilityFilter}
          onChange={(e) => pushQuery({ eligibility: e.target.value })}
          className="w-48"
        >
          <option value="all">All Progress States</option>
          <option value="eligible">Eligible to Issue</option>
          <option value="certified">Certificate Issued</option>
          <option value="in_progress">In Progress</option>
        </Select>
      </div>

      <DataTable
        caption="Student Academic Progress & Certification Readiness"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.enrollment_id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search student, course, or batch..."
        emptyMessage="No student progress records found."
      />

      {/* Module Completion Checklist Modal */}
      <ModalDialog
        open={Boolean(checklistRow)}
        onClose={() => setChecklistRow(null)}
        title={checklistRow ? `Module Completion — ${checklistRow.student_name}` : "Modules"}
        description={checklistCourse}
      >
        {checklistLoading ? (
          <p className="py-6 text-center text-sm text-slate-500">Loading modules...</p>
        ) : checklistItems.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            This course has no syllabus modules configured yet.
          </p>
        ) : (
          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {checklistItems.map((m) => (
              <li
                key={m.course_module_id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              >
                <div>
                  <span className="mr-2 font-mono text-xs text-blue-700">#{m.module_order}</span>
                  <span className="font-medium text-slate-900">{m.title}</span>
                  <span className="ml-2 text-xs text-slate-500">({m.duration_hours}h)</span>
                </div>
                {canEditModules ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={m.is_completed ? "default" : "outline"}
                    disabled={busyId === m.course_module_id}
                    onClick={() => handleToggleModule(m)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {m.is_completed ? "Completed" : "Mark Done"}
                  </Button>
                ) : (
                  <StatusBadge status={m.is_completed ? "completed" : "pending"} />
                )}
              </li>
            ))}
          </ul>
        )}
      </ModalDialog>
    </div>
  );
}
