"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  MessageSquarePlus,
  Trash2,
  Upload,
} from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { DOCUMENT_TYPES, getOptionLabel } from "@/modules/academics/constants";
import {
  addStudentNoteAction,
  deleteStudentDocumentAction,
  uploadStudentDocumentAction,
} from "@/modules/academics/students/actions";
import type { StudentActivityRow, StudentDocumentRow } from "@/modules/academics/students/queries";

interface StudentDetailProps {
  student: {
    id: string;
    student_code: string;
    full_name: string;
    email: string | null;
    phone: string;
    phone_normalized: string | null;
    alternate_phone: string | null;
    date_of_birth: string | null;
    gender: string | null;
    guardian_name: string | null;
    guardian_phone: string | null;
    address: string | null;
    city: string | null;
    highest_qualification: string | null;
    education_institution: string | null;
    passing_year: number | null;
    status: string;
    joined_at: string;
    notes: string | null;
    branches: { id: string; code: string; name: string; city: string } | null;
    leads: { id: string; lead_code: string; full_name: string; stage: string; source: string } | null;
  };
  documents: StudentDocumentRow[];
  activities: StudentActivityRow[];
  enrollments: Array<{
    id: string;
    enrolled_on: string;
    total_fee_inr: number;
    discount_inr: number;
    net_fee_inr: number;
    invoice_reference: string | null;
    payment_status: string;
    status: string;
    courses: { id: string; code: string; title: string } | null;
    batches: { id: string; code: string; name: string; start_date: string; status: string } | null;
  }>;
  canManage: boolean;
}

export function StudentDetailView({
  student,
  documents,
  activities,
  enrollments,
  canManage,
}: StudentDetailProps) {
  const router = useRouter();
  const [noteText, setNoteText] = React.useState("");
  const [noteSaving, setNoteSaving] = React.useState(false);
  const [docTitle, setDocTitle] = React.useState("");
  const [docType, setDocType] = React.useState("id_proof");
  const [docFile, setDocFile] = React.useState<File | null>(null);
  const [docUploading, setDocUploading] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setNoteSaving(true);
    setFeedback(null);
    const res = await addStudentNoteAction({ studentId: student.id, summary: noteText.trim() });
    setNoteSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }
    setNoteText("");
    setFeedback({ type: "ok", message: "Note added to student timeline." });
    router.refresh();
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile || !docTitle.trim()) {
      setFeedback({ type: "err", message: "Provide a document title and choose a file." });
      return;
    }

    setDocUploading(true);
    setFeedback(null);

    const formData = new FormData();
    formData.set("studentId", student.id);
    formData.set("documentType", docType);
    formData.set("title", docTitle.trim());
    formData.set("file", docFile);

    const res = await uploadStudentDocumentAction(formData);
    setDocUploading(false);

    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }

    setDocTitle("");
    setDocFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setFeedback({ type: "ok", message: "Document uploaded to private student vault." });
    router.refresh();
  };

  const handleDeleteDoc = async (docId: string) => {
    setFeedback(null);
    const res = await deleteStudentDocumentAction({ studentId: student.id, documentId: docId });
    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }
    setFeedback({ type: "ok", message: "Document deleted." });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/students"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Students
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {student.branches ? (
            <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
              {student.branches.code} — {student.branches.name}
            </span>
          ) : null}
          <StatusBadge status={student.status} />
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

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Profile & Contact Summary */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-mono text-xs font-semibold text-blue-600">{student.student_code}</p>
                <CardTitle className="mt-1 text-xl">{student.full_name}</CardTitle>
              </div>
              {student.leads ? (
                <Link
                  href={`/crm/leads/${student.leads.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  CRM Lead: {student.leads.lead_code}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-slate-500">Primary Mobile</p>
              <p className="font-medium text-slate-900">{student.phone_normalized ?? student.phone}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Email</p>
              <p className="font-medium text-slate-900">{student.email ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Education</p>
              <p className="font-medium text-slate-900">
                {student.highest_qualification ?? "—"}
                {student.education_institution ? ` • ${student.education_institution}` : ""}
                {student.passing_year ? ` (${student.passing_year})` : ""}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Joined On (IST)</p>
              <p className="font-medium text-slate-900">
                <DateTimeText value={student.joined_at} />
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Guardian</p>
              <p className="text-slate-800">
                {student.guardian_name ?? "—"}
                {student.guardian_phone ? ` (${student.guardian_phone})` : ""}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Location</p>
              <p className="text-slate-800">
                {[student.address, student.city].filter(Boolean).join(", ") || "—"}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Private Documents Vault */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Protected Documents
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {documents.length === 0 ? (
              <p className="text-xs text-slate-500">No documents uploaded yet.</p>
            ) : (
              <ul className="space-y-2">
                {documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{doc.title}</p>
                      <p className="text-slate-500">
                        {getOptionLabel(DOCUMENT_TYPES, doc.document_type)} •{" "}
                        {doc.file_size_bytes ? `${Math.round(doc.file_size_bytes / 1024)} KB` : "File"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <a
                        href={`/api/students/${student.id}/documents/${doc.id}?download=1`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Download ${doc.title}`}
                        className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                      </a>
                      {canManage ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${doc.title}`}
                          onClick={() => handleDeleteDoc(doc.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {canManage ? (
              <form
                onSubmit={handleUploadDocument}
                className="space-y-2.5 border-t border-slate-100 pt-3"
              >
                <p className="text-xs font-semibold text-slate-700">Upload Document (PDF / Image, max 10 MB)</p>
                <div>
                  <Label htmlFor="doc-type">Document Type</Label>
                  <Select
                    id="doc-type"
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                  >
                    {DOCUMENT_TYPES.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="doc-title">Title</Label>
                  <Input
                    id="doc-title"
                    placeholder="Aadhaar / Degree Marksheet"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="doc-file">File</Label>
                  <input
                    id="doc-file"
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-slate-600 file:mr-2 file:rounded-md file:border file:border-slate-200 file:bg-slate-50 file:px-2.5 file:py-1 file:text-xs file:font-medium"
                  />
                </div>
                <Button type="submit" size="sm" className="w-full" disabled={docUploading}>
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {docUploading ? "Uploading..." : "Upload Document"}
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Course Enrollments Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Course Enrollments & Fee Summary</CardTitle>
        </CardHeader>
        <CardContent>
          {enrollments.length === 0 ? (
            <p className="text-sm text-slate-500">No enrollments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Course & Batch</th>
                    <th className="py-2 pr-4">Enrolled On</th>
                    <th className="py-2 pr-4 text-right">Course Fee</th>
                    <th className="py-2 pr-4 text-right">Discount</th>
                    <th className="py-2 pr-4 text-right">Payable</th>
                    <th className="py-2 pr-4">Invoice / Payment</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {enrollments.map((enr) => (
                    <tr key={enr.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium text-slate-900">{enr.courses?.title ?? "—"}</div>
                        <div className="text-xs text-slate-500">
                          {enr.batches?.code} • {enr.batches?.name}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        <DateTimeText value={enr.enrolled_on} />
                      </td>
                      <td className="py-2.5 pr-4 text-right">
                        <CurrencyText value={enr.total_fee_inr} />
                      </td>
                      <td className="py-2.5 pr-4 text-right text-slate-600">
                        <CurrencyText value={enr.discount_inr} />
                      </td>
                      <td className="py-2.5 pr-4 text-right font-semibold">
                        <CurrencyText value={enr.net_fee_inr} />
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="flex flex-col gap-1">
                          <StatusBadge status={enr.payment_status} />
                          {enr.invoice_reference ? (
                            <span className="font-mono text-xs text-slate-500">
                              {enr.invoice_reference}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5">
                        <StatusBadge status={enr.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Activity Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Student Activity History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canManage ? (
            <form onSubmit={handleAddNote} className="flex flex-col gap-2 sm:flex-row">
              <Textarea
                rows={2}
                aria-label="Add activity note"
                placeholder="Record counseling update, parent communication, or academic milestone..."
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" disabled={noteSaving || !noteText.trim()} className="sm:self-end">
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                {noteSaving ? "Saving..." : "Add Note"}
              </Button>
            </form>
          ) : null}

          {activities.length === 0 ? (
            <p className="text-sm text-slate-500">No activity events recorded yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {activities.map((act) => (
                <li
                  key={act.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <span className="mr-2 rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
                      {act.activity_type.replaceAll("_", " ")}
                    </span>
                    <span className="text-slate-900">{act.summary}</span>
                    <p className="mt-0.5 text-xs text-slate-500">By {act.actor_name}</p>
                  </div>
                  <DateTimeText value={act.created_at} mode="datetime" className="text-xs text-slate-500" />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
