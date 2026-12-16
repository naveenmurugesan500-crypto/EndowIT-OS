"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Award, ClipboardEdit, Plus } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import type { BatchOption } from "@/modules/academics/batches/queries";
import {
  ASSESSMENT_STATUSES,
  ASSESSMENT_TYPES,
  SUBMISSION_STATUSES,
  getOptionLabel,
} from "@/modules/academics/constants";
import {
  createAssessmentAction,
  fetchAssessmentGradebookAction,
  recordAssessmentMarksAction,
} from "@/modules/academics/assessments/actions";
import type {
  AssessmentListRow,
  GradebookStudentRow,
} from "@/modules/academics/assessments/queries";
import {
  createAssessmentSchema,
  type CreateAssessmentInput,
} from "@/modules/academics/assessments/schemas";

interface AssessmentsManagerProps {
  rows: AssessmentListRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  batchFilter: string;
  typeFilter: string;
  batches: BatchOption[];
  canManage: boolean;
}

export function AssessmentsManager({
  rows,
  totalCount,
  page,
  pageSize,
  search,
  batchFilter,
  typeFilter,
  batches,
  canManage,
}: AssessmentsManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  // Gradebook state
  const [gradingAssessment, setGradingAssessment] = React.useState<{
    id: string;
    title: string;
    max_marks: number;
    passing_marks: number;
  } | null>(null);
  const [gradebookRows, setGradebookRows] = React.useState<GradebookStudentRow[]>([]);
  const [marksDraft, setMarksDraft] = React.useState<
    Record<
      string,
      {
        marks: string;
        status: "pending" | "submitted" | "graded" | "absent" | "retest";
        feedback: string;
      }
    >
  >({});
  const [gradebookLoading, setGradebookLoading] = React.useState(false);
  const [savingMarks, setSavingMarks] = React.useState(false);

  const form = useForm<CreateAssessmentInput>({
    resolver: zodResolver(createAssessmentSchema) as never,
    defaultValues: {
      batchId: batches[0]?.id ?? "",
      title: "",
      assessmentType: "assignment",
      maxMarks: 100,
      passingMarks: 50,
      dueDate: "",
      instructions: "",
      status: "published",
    },
  });

  const pushQuery = React.useCallback(
    (updates: Record<string, string | number | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === undefined || v === "" || v === "all") {
          next.delete(k);
        } else {
          next.set(k, String(v));
        }
      }
      router.push(`${pathname}?${next.toString()}`);
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== search) {
        pushQuery({ search: searchInput, page: 1 });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search, pushQuery]);

  const openCreateModal = () => {
    setServerError(null);
    form.reset({
      batchId: batches[0]?.id ?? "",
      title: "",
      assessmentType: "assignment",
      maxMarks: 100,
      passingMarks: 50,
      dueDate: "",
      instructions: "",
      status: "published",
    });
    setCreateOpen(true);
  };

  const onCreateSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const res = await createAssessmentAction(values);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    setCreateOpen(false);
    setFeedback({ type: "ok", message: "Assessment created and assigned to batch." });
    router.refresh();
  });

  const openGradebook = async (row: AssessmentListRow) => {
    setGradingAssessment({
      id: row.id,
      title: row.title,
      max_marks: row.max_marks,
      passing_marks: row.passing_marks,
    });
    setGradebookLoading(true);
    setServerError(null);

    const res = await fetchAssessmentGradebookAction(row.id);
    setGradebookLoading(false);
    if (!res.ok) {
      setGradingAssessment(null);
      setFeedback({ type: "err", message: res.error });
      return;
    }

    setGradebookRows(res.data.students);
    const init: Record<
      string,
      {
        marks: string;
        status: "pending" | "submitted" | "graded" | "absent" | "retest";
        feedback: string;
      }
    > = {};
    for (const s of res.data.students) {
      init[s.student_id] = {
        marks: s.marks_obtained !== null ? String(s.marks_obtained) : "",
        status: s.status,
        feedback: s.feedback ?? "",
      };
    }
    setMarksDraft(init);
  };

  const handleSaveMarks = async () => {
    if (!gradingAssessment) return;
    setSavingMarks(true);
    setServerError(null);

    const entries = gradebookRows.map((s) => {
      const draft = marksDraft[s.student_id] ?? { marks: "", status: "pending", feedback: "" };
      const numericMark = draft.marks.trim() === "" ? null : Number(draft.marks);
      return {
        studentId: s.student_id,
        enrollmentId: s.enrollment_id,
        marksObtained: numericMark,
        status:
          numericMark !== null && draft.status === "pending" ? ("graded" as const) : draft.status,
        feedback: draft.feedback,
      };
    });

    const res = await recordAssessmentMarksAction({
      assessmentId: gradingAssessment.id,
      entries,
    });
    setSavingMarks(false);

    if (!res.ok) {
      setServerError(res.error);
      return;
    }

    setGradingAssessment(null);
    setFeedback({
      type: "ok",
      message: `Saved assessment grades for ${res.data.count} student(s).`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<AssessmentListRow>[] = [
    {
      key: "title",
      header: "Assessment",
      cell: (row) => (
        <div>
          <div className="font-semibold text-slate-900">{row.title}</div>
          <div className="text-xs text-slate-500">
            {getOptionLabel(ASSESSMENT_TYPES, row.assessment_type)} • {row.course_title}
          </div>
        </div>
      ),
    },
    {
      key: "batch",
      header: "Batch",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-mono font-semibold text-blue-700">{row.batch_code}</div>
          <div className="text-slate-600">{row.batch_name}</div>
        </div>
      ),
    },
    {
      key: "marks",
      header: "Passing / Max",
      cell: (row) => (
        <span className="font-mono text-xs text-slate-800">
          {row.passing_marks} / {row.max_marks}
        </span>
      ),
    },
    {
      key: "due",
      header: "Due Date (IST)",
      cell: (row) => <DateTimeText value={row.due_date} className="text-xs text-slate-600" />,
    },
    {
      key: "performance",
      header: "Performance",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-semibold text-slate-900">
            Avg: {row.avg_marks} / {row.max_marks}
          </div>
          <div className="text-slate-500">
            {row.graded_count} graded • {row.passed_count} passed
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <Button type="button" variant="outline" size="sm" onClick={() => openGradebook(row)}>
          {canManage ? (
            <>
              <ClipboardEdit className="h-3.5 w-3.5" aria-hidden="true" />
              Gradebook
            </>
          ) : (
            <>
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              View Marks
            </>
          )}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter by batch"
            value={batchFilter}
            onChange={(e) => pushQuery({ batchId: e.target.value, page: 1 })}
            className="w-48"
          >
            <option value="all">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by assessment type"
            value={typeFilter}
            onChange={(e) => pushQuery({ assessmentType: e.target.value, page: 1 })}
            className="w-44"
          >
            <option value="all">All Types</option>
            {ASSESSMENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </div>

        {canManage ? (
          <Button type="button" onClick={openCreateModal} disabled={batches.length === 0}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Assessment
          </Button>
        ) : null}
      </div>

      <DataTable
        caption="Batch Assessments & Gradebook Reports"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search assessment title..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No assessments created yet."
      />

      {/* Create Assessment Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Batch Assessment"
        description="Assign quizzes, practicals, capstone projects, or exams to a batch."
      >
        <form onSubmit={onCreateSubmit} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="ass-batch">Target Batch *</Label>
              <Select id="ass-batch" {...form.register("batchId")}>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="ass-type">Assessment Type *</Label>
              <Select id="ass-type" {...form.register("assessmentType")}>
                {ASSESSMENT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="ass-title">Title *</Label>
            <Input
              id="ass-title"
              placeholder="Module 2 Practical Evaluation"
              {...form.register("title")}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="ass-max">Max Marks *</Label>
              <Input
                id="ass-max"
                type="number"
                min={1}
                {...form.register("maxMarks", { valueAsNumber: true })}
              />
            </div>
            <div>
              <Label htmlFor="ass-pass">Passing Marks *</Label>
              <Input
                id="ass-pass"
                type="number"
                min={0}
                {...form.register("passingMarks", { valueAsNumber: true })}
              />
              {form.formState.errors.passingMarks ? (
                <p className="mt-1 text-xs text-red-600">
                  {form.formState.errors.passingMarks.message}
                </p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="ass-due">Due Date (IST)</Label>
              <Input id="ass-due" type="date" {...form.register("dueDate")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="ass-status">Status *</Label>
              <Select id="ass-status" {...form.register("status")}>
                {ASSESSMENT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="ass-inst">Instructions</Label>
            <Textarea id="ass-inst" rows={2} {...form.register("instructions")} />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Saving..." : "Create Assessment"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Assessment Gradebook Modal */}
      <ModalDialog
        open={Boolean(gradingAssessment)}
        onClose={() => setGradingAssessment(null)}
        title={gradingAssessment ? `Gradebook — ${gradingAssessment.title}` : "Gradebook"}
        description={
          gradingAssessment
            ? `Max Marks: ${gradingAssessment.max_marks} • Passing Marks: ${gradingAssessment.passing_marks}`
            : ""
        }
        maxWidthClass="max-w-3xl"
      >
        {gradebookLoading ? (
          <p className="py-8 text-center text-sm text-slate-500">Loading student roster...</p>
        ) : gradebookRows.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No students enrolled in batch.</p>
        ) : (
          <div className="space-y-4">
            {serverError ? (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {serverError}
              </div>
            ) : null}

            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {gradebookRows.map((s) => {
                const draft = marksDraft[s.student_id] ?? {
                  marks: "",
                  status: "pending" as const,
                  feedback: "",
                };
                return (
                  <div
                    key={s.student_id}
                    className="grid items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-4">
                      <p className="font-medium text-slate-900">{s.student_name}</p>
                      <p className="font-mono text-xs text-slate-500">{s.student_code}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        step="0.5"
                        min={0}
                        max={gradingAssessment?.max_marks}
                        aria-label={`Marks for ${s.student_name}`}
                        disabled={!canManage}
                        placeholder="Marks"
                        value={draft.marks}
                        onChange={(e) =>
                          setMarksDraft((prev) => ({
                            ...prev,
                            [s.student_id]: {
                              ...draft,
                              marks: e.target.value,
                              status: e.target.value.trim() ? "graded" : draft.status,
                            },
                          }))
                        }
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Select
                        aria-label={`Status for ${s.student_name}`}
                        disabled={!canManage}
                        value={draft.status}
                        onChange={(e) =>
                          setMarksDraft((prev) => ({
                            ...prev,
                            [s.student_id]: {
                              ...draft,
                              status: e.target.value as
                                | "pending"
                                | "submitted"
                                | "graded"
                                | "absent"
                                | "retest",
                            },
                          }))
                        }
                      >
                        {SUBMISSION_STATUSES.map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="sm:col-span-3">
                      <Input
                        aria-label={`Feedback for ${s.student_name}`}
                        disabled={!canManage}
                        placeholder="Feedback"
                        value={draft.feedback}
                        onChange={(e) =>
                          setMarksDraft((prev) => ({
                            ...prev,
                            [s.student_id]: {
                              ...draft,
                              feedback: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {canManage ? (
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setGradingAssessment(null)}
                >
                  Cancel
                </Button>
                <Button type="button" disabled={savingMarks} onClick={handleSaveMarks}>
                  {savingMarks ? "Saving..." : "Save Marks"}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
