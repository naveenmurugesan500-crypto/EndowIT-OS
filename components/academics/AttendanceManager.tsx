"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCheck, ClipboardCheck, History, Pencil, Plus } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BatchOption, TrainerOption } from "@/modules/academics/batches/queries";
import { ATTENDANCE_STATUSES, DELIVERY_MODES } from "@/modules/academics/constants";
import {
  bulkMarkAttendanceAction,
  correctAttendanceAction,
  createClassSessionAction,
  fetchAttendanceCorrectionsAction,
  fetchSessionRosterAction,
} from "@/modules/academics/attendance/actions";
import type {
  AttendanceCorrectionRow,
  BatchAttendanceReportRow,
  ClassSessionRow,
  SessionRosterEntry,
  StudentAttendanceReportRow,
  TrainerAttendanceReportRow,
} from "@/modules/academics/attendance/queries";
import {
  createClassSessionSchema,
  type CreateClassSessionInput,
} from "@/modules/academics/attendance/schemas";

interface AttendanceManagerProps {
  sessions: ClassSessionRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  batchFilter: string;
  dateFrom: string;
  dateTo: string;
  batches: BatchOption[];
  trainers: TrainerOption[];
  batchReports: BatchAttendanceReportRow[];
  trainerReports: TrainerAttendanceReportRow[];
  studentReports: StudentAttendanceReportRow[];
  canManage: boolean;
}

type TabKey = "sessions" | "students" | "batches" | "trainers";

export function AttendanceManager({
  sessions,
  totalCount,
  page,
  pageSize,
  batchFilter,
  dateFrom,
  dateTo,
  batches,
  trainers,
  batchReports,
  trainerReports,
  studentReports,
  canManage,
}: AttendanceManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = React.useState<TabKey>("sessions");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  // Marking Roster state
  const [markingSession, setMarkingSession] = React.useState<ClassSessionRow | null>(null);
  const [roster, setRoster] = React.useState<SessionRosterEntry[]>([]);
  const [rosterDraft, setRosterDraft] = React.useState<
    Record<string, { status: "present" | "absent" | "late" | "leave"; remarks: string }>
  >({});
  const [rosterLoading, setRosterLoading] = React.useState(false);
  const [savingMarks, setSavingMarks] = React.useState(false);

  // Correction modal state
  const [correctingEntry, setCorrectingEntry] = React.useState<SessionRosterEntry | null>(null);
  const [corrStatus, setCorrStatus] = React.useState<"present" | "absent" | "late" | "leave">("present");
  const [corrRemarks, setCorrRemarks] = React.useState("");
  const [corrReason, setCorrReason] = React.useState("");
  const [corrHistory, setCorrHistory] = React.useState<AttendanceCorrectionRow[]>([]);
  const [corrSaving, setCorrSaving] = React.useState(false);

  const sessionForm = useForm<CreateClassSessionInput>({
    resolver: zodResolver(createClassSessionSchema) as never,
    defaultValues: {
      batchId: batches[0]?.id ?? "",
      sessionDate: getISTTodayISO(),
      startTime: "10:00",
      endTime: "12:00",
      topic: "",
      trainerId: batches[0]?.trainer_id ?? trainers[0]?.id ?? "",
      deliveryMode: "offline",
      locationOrLink: "Classroom 1",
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

  const openCreateModal = () => {
    setServerError(null);
    const defaultBatch = batches[0];
    sessionForm.reset({
      batchId: defaultBatch?.id ?? "",
      sessionDate: getISTTodayISO(),
      startTime: "10:00",
      endTime: "12:00",
      topic: "",
      trainerId: defaultBatch?.trainer_id ?? trainers[0]?.id ?? "",
      deliveryMode: "offline",
      locationOrLink: "Classroom 1",
    });
    setCreateOpen(true);
  };

  const onCreateSession = sessionForm.handleSubmit(async (values) => {
    setServerError(null);
    const res = await createClassSessionAction(values);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    setCreateOpen(false);
    setFeedback({ type: "ok", message: "Class session created. Click Mark to record attendance." });
    router.refresh();
  });

  const openMarkingModal = async (session: ClassSessionRow) => {
    setMarkingSession(session);
    setRosterLoading(true);
    setServerError(null);
    const res = await fetchSessionRosterAction(session.id);
    setRosterLoading(false);

    if (!res.ok) {
      setMarkingSession(null);
      setFeedback({ type: "err", message: res.error });
      return;
    }

    setRoster(res.data.roster);
    const initDraft: Record<
      string,
      { status: "present" | "absent" | "late" | "leave"; remarks: string }
    > = {};
    for (const r of res.data.roster) {
      initDraft[r.enrollment_id] = {
        status: r.status ?? "present",
        remarks: r.remarks ?? "",
      };
    }
    setRosterDraft(initDraft);
  };

  const handleMarkAllPresent = () => {
    setRosterDraft((prev) => {
      const next = { ...prev };
      for (const item of roster) {
        next[item.enrollment_id] = {
          status: "present",
          remarks: next[item.enrollment_id]?.remarks ?? "",
        };
      }
      return next;
    });
  };

  const handleSaveBulkAttendance = async () => {
    if (!markingSession) return;
    setSavingMarks(true);
    setServerError(null);

    const entries = roster.map((r) => ({
      enrollmentId: r.enrollment_id,
      status: rosterDraft[r.enrollment_id]?.status ?? "present",
      remarks: rosterDraft[r.enrollment_id]?.remarks ?? "",
    }));

    const res = await bulkMarkAttendanceAction({
      sessionId: markingSession.id,
      entries,
    });
    setSavingMarks(false);

    if (!res.ok) {
      setServerError(res.error);
      return;
    }

    setMarkingSession(null);
    setFeedback({
      type: "ok",
      message: `Recorded attendance for ${res.data.count} student(s).`,
    });
    router.refresh();
  };

  const openCorrectionModal = async (entry: SessionRosterEntry) => {
    if (!entry.attendance_id) return;
    setCorrectingEntry(entry);
    setCorrStatus(entry.status ?? "present");
    setCorrRemarks(entry.remarks ?? "");
    setCorrReason("");
    setCorrHistory([]);
    setServerError(null);
    const res = await fetchAttendanceCorrectionsAction(entry.attendance_id);
    if (res.ok) {
      setCorrHistory(res.data);
    }
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingEntry?.attendance_id) return;
    setCorrSaving(true);
    setServerError(null);
    const res = await correctAttendanceAction({
      attendanceId: correctingEntry.attendance_id,
      newStatus: corrStatus,
      newRemarks: corrRemarks,
      reason: corrReason,
    });
    setCorrSaving(false);

    if (!res.ok) {
      setServerError(res.error);
      return;
    }

    const sessionId = markingSession?.id;
    setCorrectingEntry(null);
    setFeedback({ type: "ok", message: "Attendance corrected with immutable audit history." });
    if (sessionId) {
      const refreshed = await fetchSessionRosterAction(sessionId);
      if (refreshed.ok) {
        setRoster(refreshed.data.roster);
      }
    }
    router.refresh();
  };

  const sessionColumns: DataTableColumn<ClassSessionRow>[] = [
    {
      key: "date",
      header: "Date (IST)",
      cell: (row) => (
        <div>
          <div className="font-semibold text-slate-900">
            <DateTimeText value={row.session_date} />
          </div>
          {row.start_time ? (
            <div className="text-xs text-slate-500">
              {row.start_time.slice(0, 5)}
              {row.end_time ? ` – ${row.end_time.slice(0, 5)}` : ""}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "batch",
      header: "Batch & Topic",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.topic}</div>
          <div className="text-xs text-slate-500">
            {row.batch_code} — {row.batch_name}
          </div>
        </div>
      ),
    },
    {
      key: "trainer",
      header: "Trainer & Location",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800">{row.trainer_name ?? "Unassigned"}</div>
          <div className="text-slate-500">{row.location_or_link ?? row.delivery_mode}</div>
        </div>
      ),
    },
    {
      key: "summary",
      header: "P / A / L / Lv",
      cell: (row) => (
        <div className="flex items-center gap-1.5 font-mono text-xs">
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">
            P:{row.present_count}
          </span>
          <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">A:{row.absent_count}</span>
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">
            L:{row.late_count}
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
            Lv:{row.leave_count}
          </span>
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
        <Button type="button" variant="outline" size="sm" onClick={() => openMarkingModal(row)}>
          <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {row.marked_count > 0 ? "View / Mark" : "Mark Attendance"}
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

      {/* Tab Switcher + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1">
          {(
            [
              { id: "sessions", label: "Class Sessions" },
              { id: "students", label: "Student % Report" },
              { id: "batches", label: "Batch Reports" },
              { id: "trainers", label: "Trainer Reports" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={
                activeTab === tab.id
                  ? "rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  : "rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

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

          <Input
            type="date"
            aria-label="From date"
            value={dateFrom}
            onChange={(e) => pushQuery({ dateFrom: e.target.value, page: 1 })}
            className="w-36"
          />
          <Input
            type="date"
            aria-label="To date"
            value={dateTo}
            onChange={(e) => pushQuery({ dateTo: e.target.value, page: 1 })}
            className="w-36"
          />

          {canManage ? (
            <Button type="button" onClick={openCreateModal} disabled={batches.length === 0}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Session
            </Button>
          ) : null}
        </div>
      </div>

      {activeTab === "sessions" ? (
        <DataTable
          caption="Class Sessions & Daily Attendance"
          columns={sessionColumns}
          rows={sessions}
          rowKey={(r) => r.id}
          page={page}
          pageSize={pageSize}
          totalCount={totalCount}
          onPageChange={(nextPage) => pushQuery({ page: nextPage })}
          emptyMessage="No class sessions scheduled yet."
        />
      ) : null}

      {activeTab === "students" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Student Attendance Percentage Report</CardTitle>
          </CardHeader>
          <CardContent>
            {studentReports.length === 0 ? (
              <p className="text-sm text-slate-500">No attendance marked yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Batch</th>
                      <th className="py-2 pr-4 text-right">Marked</th>
                      <th className="py-2 pr-4 text-right">Present</th>
                      <th className="py-2 pr-4 text-right">Late</th>
                      <th className="py-2 pr-4 text-right">Absent</th>
                      <th className="py-2 pr-4 text-right">Leave</th>
                      <th className="py-2 text-right">Attendance %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentReports.map((r) => (
                      <tr key={r.enrollment_id}>
                        <td className="py-2.5 pr-4">
                          <div className="font-medium text-slate-900">{r.student_name}</div>
                          <div className="font-mono text-xs text-slate-500">{r.student_code}</div>
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-700">
                          {r.batch_code}
                        </td>
                        <td className="py-2.5 pr-4 text-right">{r.marked_count}</td>
                        <td className="py-2.5 pr-4 text-right text-emerald-700">{r.present_count}</td>
                        <td className="py-2.5 pr-4 text-right text-amber-700">{r.late_count}</td>
                        <td className="py-2.5 pr-4 text-right text-red-700">{r.absent_count}</td>
                        <td className="py-2.5 pr-4 text-right text-slate-600">{r.leave_count}</td>
                        <td className="py-2.5 text-right font-bold text-slate-900">
                          {r.attendance_pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "batches" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Batch-Wise Attendance Summary</CardTitle>
          </CardHeader>
          <CardContent>
            {batchReports.length === 0 ? (
              <p className="text-sm text-slate-500">No batch attendance recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Batch</th>
                      <th className="py-2 pr-4 text-right">Sessions Marked</th>
                      <th className="py-2 pr-4 text-right">Total Marks</th>
                      <th className="py-2 pr-4 text-right">Present + Late</th>
                      <th className="py-2 text-right">Average %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batchReports.map((b) => (
                      <tr key={b.batch_id}>
                        <td className="py-2.5 pr-4">
                          <span className="font-mono text-xs font-semibold text-blue-700">
                            {b.batch_code}
                          </span>{" "}
                          <span className="font-medium text-slate-900">{b.batch_name}</span>
                        </td>
                        <td className="py-2.5 pr-4 text-right">{b.sessions_count}</td>
                        <td className="py-2.5 pr-4 text-right">{b.total_marked}</td>
                        <td className="py-2.5 pr-4 text-right text-emerald-700">
                          {b.present_or_late}
                        </td>
                        <td className="py-2.5 text-right font-bold text-slate-900">
                          {b.attendance_pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "trainers" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Trainer-Wise Attendance Summary</CardTitle>
          </CardHeader>
          <CardContent>
            {trainerReports.length === 0 ? (
              <p className="text-sm text-slate-500">No trainer attendance recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Trainer</th>
                      <th className="py-2 pr-4 text-right">Sessions</th>
                      <th className="py-2 pr-4 text-right">Marks Recorded</th>
                      <th className="py-2 pr-4 text-right">Present + Late</th>
                      <th className="py-2 text-right">Average %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trainerReports.map((t) => (
                      <tr key={t.trainer_id}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{t.trainer_name}</td>
                        <td className="py-2.5 pr-4 text-right">{t.sessions_count}</td>
                        <td className="py-2.5 pr-4 text-right">{t.total_marked}</td>
                        <td className="py-2.5 pr-4 text-right text-emerald-700">
                          {t.present_or_late}
                        </td>
                        <td className="py-2.5 text-right font-bold text-slate-900">
                          {t.attendance_pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Create Class Session Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Schedule Class Session"
        description="Creates an attendance-ready class session in IST."
      >
        <form onSubmit={onCreateSession} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div>
            <Label htmlFor="sess-batch">Batch *</Label>
            <Select id="sess-batch" {...sessionForm.register("batchId")}>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="sess-topic">Session Topic *</Label>
            <Input
              id="sess-topic"
              placeholder="Next.js Server Actions & Supabase RLS"
              {...sessionForm.register("topic")}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="sess-date">Date (IST) *</Label>
              <Input id="sess-date" type="date" {...sessionForm.register("sessionDate")} />
            </div>
            <div>
              <Label htmlFor="sess-start">Start Time</Label>
              <Input id="sess-start" type="time" {...sessionForm.register("startTime")} />
            </div>
            <div>
              <Label htmlFor="sess-end">End Time</Label>
              <Input id="sess-end" type="time" {...sessionForm.register("endTime")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="sess-trainer">Trainer</Label>
              <Select id="sess-trainer" {...sessionForm.register("trainerId")}>
                <option value="">Default Batch Trainer</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sess-mode">Mode</Label>
              <Select id="sess-mode" {...sessionForm.register("deliveryMode")}>
                {DELIVERY_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="sess-loc">Classroom / Link</Label>
              <Input id="sess-loc" placeholder="Lab 2 / Meet link" {...sessionForm.register("locationOrLink")} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={sessionForm.formState.isSubmitting}>
              {sessionForm.formState.isSubmitting ? "Creating..." : "Create Session"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk Mark & Correction Roster Modal */}
      <ModalDialog
        open={Boolean(markingSession)}
        onClose={() => setMarkingSession(null)}
        title={
          markingSession
            ? `Attendance — ${markingSession.batch_code} (${markingSession.topic})`
            : "Mark Attendance"
        }
        description={markingSession ? `Session Date (IST): ${markingSession.session_date}` : ""}
        maxWidthClass="max-w-3xl"
      >
        {rosterLoading ? (
          <p className="py-8 text-center text-sm text-slate-500">Loading active batch roster...</p>
        ) : roster.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No active or paused students enrolled in this batch yet.
          </p>
        ) : (
          <div className="space-y-4">
            {serverError ? (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {serverError}
              </div>
            ) : null}

            {canManage ? (
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">{roster.length} student(s) in cohort</span>
                <Button type="button" variant="outline" size="sm" onClick={handleMarkAllPresent}>
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark All Present
                </Button>
              </div>
            ) : null}

            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {roster.map((entry) => {
                const draft = rosterDraft[entry.enrollment_id] ?? {
                  status: "present" as const,
                  remarks: "",
                };
                return (
                  <div
                    key={entry.enrollment_id}
                    className="grid items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-4">
                      <p className="font-medium text-slate-900">{entry.student_name}</p>
                      <p className="font-mono text-xs text-slate-500">{entry.student_code}</p>
                    </div>

                    <div className="sm:col-span-3">
                      <Select
                        aria-label={`Attendance status for ${entry.student_name}`}
                        disabled={!canManage || Boolean(entry.attendance_id)}
                        value={entry.attendance_id ? entry.status ?? "present" : draft.status}
                        onChange={(e) =>
                          setRosterDraft((prev) => ({
                            ...prev,
                            [entry.enrollment_id]: {
                              ...draft,
                              status: e.target.value as "present" | "absent" | "late" | "leave",
                            },
                          }))
                        }
                      >
                        {ATTENDANCE_STATUSES.map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="sm:col-span-3">
                      <Input
                        aria-label={`Remarks for ${entry.student_name}`}
                        placeholder="Remarks..."
                        disabled={!canManage || Boolean(entry.attendance_id)}
                        value={entry.attendance_id ? entry.remarks ?? "" : draft.remarks}
                        onChange={(e) =>
                          setRosterDraft((prev) => ({
                            ...prev,
                            [entry.enrollment_id]: {
                              ...draft,
                              remarks: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>

                    <div className="flex justify-end sm:col-span-2">
                      {entry.attendance_id && canManage ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openCorrectionModal(entry)}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Correct
                        </Button>
                      ) : entry.attendance_id ? (
                        <StatusBadge status={entry.status ?? "present"} />
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {canManage ? (
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <Button type="button" variant="outline" onClick={() => setMarkingSession(null)}>
                  Close
                </Button>
                <Button
                  type="button"
                  disabled={savingMarks}
                  onClick={handleSaveBulkAttendance}
                >
                  {savingMarks ? "Saving..." : "Save Session Attendance"}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </ModalDialog>

      {/* Atomic Attendance Correction Modal */}
      <ModalDialog
        open={Boolean(correctingEntry)}
        onClose={() => setCorrectingEntry(null)}
        title={
          correctingEntry ? `Correct Attendance — ${correctingEntry.student_name}` : "Correct Attendance"
        }
        description="Updates row under transaction lock and appends an immutable audit trail entry."
      >
        <form onSubmit={handleSaveCorrection} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="corr-status">New Status *</Label>
              <Select
                id="corr-status"
                value={corrStatus}
                onChange={(e) =>
                  setCorrStatus(e.target.value as "present" | "absent" | "late" | "leave")
                }
              >
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="corr-remarks">Updated Remarks</Label>
              <Input
                id="corr-remarks"
                value={corrRemarks}
                onChange={(e) => setCorrRemarks(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="corr-reason">Correction Reason *</Label>
            <Textarea
              id="corr-reason"
              rows={2}
              placeholder="Medical leave approved / arrived after roll call"
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
            />
          </div>

          {corrHistory.length > 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                Prior Corrections
              </p>
              <ul className="space-y-1.5 text-xs text-slate-600">
                {corrHistory.map((ch) => (
                  <li key={ch.id}>
                    {ch.old_status} → <strong>{ch.new_status}</strong> ({ch.reason}) — {ch.actor_name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={() => setCorrectingEntry(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={corrSaving}>
              {corrSaving ? "Saving..." : "Apply Correction"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
