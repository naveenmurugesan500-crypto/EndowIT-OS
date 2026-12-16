"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRightLeft } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { transferStudentBatchAction } from "@/modules/academics/batches/actions";

interface BatchDetailViewProps {
  batch: {
    id: string;
    code: string;
    name: string;
    start_date: string;
    end_date: string | null;
    schedule_summary: string;
    mode: string;
    capacity: number;
    status: string;
    courses: { id: string; code: string; title: string; base_fee_inr: number } | null;
    profiles: { id: string; full_name: string; email: string } | null;
    branches: { id: string; code: string; name: string; city: string } | null;
  };
  enrollments: Array<{
    id: string;
    enrolled_on: string;
    net_fee_inr: number;
    payment_status: string;
    status: string;
    students: {
      id: string;
      student_code: string;
      full_name: string;
      phone_normalized: string | null;
      status: string;
    } | null;
  }>;
  transfers: Array<{
    id: string;
    reason: string | null;
    created_at: string;
    students: { id: string; student_code: string; full_name: string } | null;
    from_batch: { id: string; code: string; name: string } | null;
    to_batch: { id: string; code: string; name: string } | null;
    profiles: { full_name: string } | null;
  }>;
  siblingBatches: Array<{
    id: string;
    code: string;
    name: string;
    capacity: number;
    enrolled_count: number;
  }>;
  canTransfer: boolean;
}

export function BatchDetailView({
  batch,
  enrollments,
  transfers,
  siblingBatches,
  canTransfer,
}: BatchDetailViewProps) {
  const router = useRouter();
  const [transferringEnrollmentId, setTransferringEnrollmentId] = React.useState<string | null>(null);
  const [transferStudentName, setTransferStudentName] = React.useState("");
  const [toBatchId, setToBatchId] = React.useState(siblingBatches[0]?.id ?? "");
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );
  const [modalError, setModalError] = React.useState<string | null>(null);

  const activeSeatCount = enrollments.filter(
    (e) => e.status === "active" || e.status === "paused"
  ).length;

  const openTransferModal = (enrId: string, studentName: string) => {
    setTransferringEnrollmentId(enrId);
    setTransferStudentName(studentName);
    setToBatchId(siblingBatches[0]?.id ?? "");
    setReason("");
    setModalError(null);
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferringEnrollmentId || !toBatchId) return;

    setSubmitting(true);
    setModalError(null);
    const res = await transferStudentBatchAction({
      enrollmentId: transferringEnrollmentId,
      toBatchId,
      reason: reason.trim() || null,
    });
    setSubmitting(false);

    if (!res.ok) {
      setModalError(res.error);
      return;
    }

    setTransferringEnrollmentId(null);
    setFeedback({ type: "ok", message: `${transferStudentName} transferred cleanly.` });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/batches"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Batches
        </Link>

        <div className="flex items-center gap-2">
          <StatusBadge status={batch.mode} />
          <StatusBadge status={batch.status} />
        </div>
      </div>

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

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Course</CardTitle>
          </CardHeader>
          <CardContent className="text-sm font-semibold text-slate-900">
            {batch.courses?.code} — {batch.courses?.title}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Trainer & Branch</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <div className="font-semibold text-slate-900">
              {batch.profiles?.full_name ?? "Unassigned"}
            </div>
            <div className="text-xs text-slate-500">
              {batch.branches?.code} — {batch.branches?.name}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Schedule (IST)</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <div className="font-semibold text-slate-900">{batch.schedule_summary}</div>
            <div className="text-xs text-slate-500">
              Starts <DateTimeText value={batch.start_date} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Seat Occupancy</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-blue-700">
            {activeSeatCount} / {batch.capacity}
          </CardContent>
        </Card>
      </div>

      {/* Allocated Students Roster */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Allocated Student Roster</CardTitle>
        </CardHeader>
        <CardContent>
          {enrollments.length === 0 ? (
            <p className="text-sm text-slate-500">No students allocated to this batch yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Student ID</th>
                    <th className="py-2 pr-4">Student Name</th>
                    <th className="py-2 pr-4">Phone</th>
                    <th className="py-2 pr-4">Enrolled On</th>
                    <th className="py-2 pr-4 text-right">Net Fee</th>
                    <th className="py-2 pr-4">Payment</th>
                    <th className="py-2 pr-4">Enrollment</th>
                    {canTransfer ? <th className="py-2 text-right">Transfer</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrollments.map((enr) => (
                    <tr key={enr.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs text-blue-600">
                        {enr.students ? (
                          <Link href={`/students/${enr.students.id}`} className="hover:underline">
                            {enr.students.student_code}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">
                        {enr.students?.full_name ?? "—"}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {enr.students?.phone_normalized ?? "—"}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        <DateTimeText value={enr.enrolled_on} />
                      </td>
                      <td className="py-2.5 pr-4 text-right">
                        <CurrencyText value={enr.net_fee_inr} />
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusBadge status={enr.payment_status} />
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusBadge status={enr.status} />
                      </td>
                      {canTransfer ? (
                        <td className="py-2.5 text-right">
                          {(enr.status === "active" || enr.status === "paused") &&
                          siblingBatches.length > 0 ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                openTransferModal(enr.id, enr.students?.full_name ?? "Student")
                              }
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                              Transfer
                            </Button>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Transfer Audit History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Batch Transfer History</CardTitle>
        </CardHeader>
        <CardContent>
          {transfers.length === 0 ? (
            <p className="text-sm text-slate-500">No transfers recorded for this batch.</p>
          ) : (
            <ul className="space-y-2.5">
              {transfers.map((tr) => (
                <li
                  key={tr.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      {tr.students?.student_code} — {tr.students?.full_name}
                    </span>
                    <span className="mx-2 text-slate-500">moved</span>
                    <span className="font-mono text-xs text-slate-700">{tr.from_batch?.code}</span>
                    <span className="mx-1.5 text-slate-400">→</span>
                    <span className="font-mono text-xs font-semibold text-blue-700">
                      {tr.to_batch?.code}
                    </span>
                    {tr.reason ? (
                      <p className="mt-0.5 text-xs text-slate-600">Reason: {tr.reason}</p>
                    ) : null}
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    <div>{tr.profiles?.full_name ?? "Staff"}</div>
                    <DateTimeText value={tr.created_at} mode="datetime" />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ModalDialog
        open={Boolean(transferringEnrollmentId)}
        onClose={() => setTransferringEnrollmentId(null)}
        title={`Transfer Student — ${transferStudentName}`}
        description="Moves the student atomically while checking capacity locks on both batches."
      >
        <form onSubmit={handleTransfer} className="space-y-4">
          {modalError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {modalError}
            </div>
          ) : null}

          <div>
            <Label htmlFor="transfer-target-batch">Destination Batch (Same Course) *</Label>
            <Select
              id="transfer-target-batch"
              value={toBatchId}
              onChange={(e) => setToBatchId(e.target.value)}
            >
              {siblingBatches.map((sb) => (
                <option key={sb.id} value={sb.id}>
                  {sb.code} — {sb.name} ({sb.enrolled_count}/{sb.capacity} seats)
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="transfer-reason">Reason</Label>
            <Input
              id="transfer-reason"
              placeholder="Schedule preference / trainer change"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTransferringEnrollmentId(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !toBatchId}>
              {submitting ? "Transferring..." : "Confirm Transfer"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
