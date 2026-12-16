"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Download,
  Eye,
  EyeOff,
  FileText,
  Mail,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  deleteEmployeeDocumentAction,
  revealEmployeeSensitivePiiAction,
  updateEmployeeAction,
  uploadEmployeeDocumentAction,
} from "@/modules/hr/employees/actions";
import { sendPayslipEmailAction } from "@/modules/hr/payslips/actions";
import type {
  EmployeeDocumentRow,
  EmployeeLeaveBalanceRow,
} from "@/modules/hr/employees/queries";

interface PayslipHistoryItem {
  id: string;
  payslip_number: string;
  month_year: string;
  gross_inr: number;
  deductions_inr: number;
  net_pay_inr: number;
  status: string;
  paid_on: string | null;
  email_log_id: string | null;
  email_status: string | null;
  email_sent_at: string | null;
  email_error: string | null;
  recipient_email: string | null;
}

interface EmployeeDetailClientProps {
  employee: {
    id: string;
    employee_code: string;
    profile_id: string | null;
    branch_id: string | null;
    branch_name: string | null;
    full_name: string;
    email: string | null;
    personal_email: string | null;
    phone: string | null;
    department_id: string | null;
    department_name: string;
    designation_id: string | null;
    designation: string;
    shift_id: string | null;
    shift_name: string | null;
    joining_date: string;
    exit_date: string | null;
    employment_type: string;
    status: string;
    city: string | null;
    date_of_birth: string | null;
    address: string | null;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    emergency_contact_relation: string | null;
    pan_masked: string | null;
    bank_name: string | null;
    bank_account_last4: string | null;
    ifsc_code: string | null;
    uan_number: string | null;
    aadhaar_last4: string | null;
    aadhaar_masked: string | null;
    has_encrypted_aadhaar: boolean;
    has_encrypted_bank_account: boolean;
    base_salary_inr: number | null;
  };
  documents: EmployeeDocumentRow[];
  leaveBalances: EmployeeLeaveBalanceRow[];
  salaryStructure: {
    effective_from: string;
    gross_salary_inr: number;
    total_deductions_inr: number;
    net_salary_inr: number;
  } | null;
  payslips: PayslipHistoryItem[];
  editOptions: {
    branches: Array<{ id: string; name: string }>;
    departments: Array<{ id: string; code: string; name: string }>;
    designations: Array<{ id: string; title: string }>;
    shifts: Array<{ id: string; name: string }>;
  };
  canManageEmployees: boolean;
  allowSensitive: boolean;
  allowSalary: boolean;
}

export function EmployeeDetailClient({
  employee,
  documents,
  leaveBalances,
  salaryStructure,
  payslips,
  editOptions,
  canManageEmployees,
  allowSensitive,
  allowSalary,
}: EmployeeDetailClientProps) {
  const router = useRouter();
  const [docType, setDocType] = React.useState("offer_letter");
  const [docTitle, setDocTitle] = React.useState("");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [revealedPii, setRevealedPii] = React.useState<{
    aadhaarFormatted: string | null;
    bankAccountNumber: string | null;
  } | null>(null);
  const [revealing, setRevealing] = React.useState(false);
  const [sendingRunId, setSendingRunId] = React.useState<string | null>(null);

  const [editOpen, setEditOpen] = React.useState(false);
  const [savingEdit, setSavingEdit] = React.useState(false);
  const [editForm, setEditForm] = React.useState({
    branchId: employee.branch_id ?? editOptions.branches[0]?.id ?? "",
    fullName: employee.full_name,
    email: employee.email ?? "",
    personalEmail: employee.personal_email ?? "",
    phone: employee.phone ?? "",
    departmentId: employee.department_id ?? editOptions.departments[0]?.id ?? "",
    designationId: employee.designation_id ?? editOptions.designations[0]?.id ?? "",
    shiftId: employee.shift_id ?? editOptions.shifts[0]?.id ?? "",
    joiningDate: employee.joining_date,
    employmentType: employee.employment_type as "full_time" | "part_time" | "contract",
    status: employee.status as "active" | "probation" | "on_leave" | "resigned" | "terminated",
    baseSalaryInr: String(employee.base_salary_inr ?? 0),
    bankName: employee.bank_name ?? "",
    bankAccountNumber: "",
    ifscCode: employee.ifsc_code ?? "",
    aadhaarNumber: "",
    uanNumber: employee.uan_number ?? "",
    city: employee.city ?? "",
    emergencyContactName: employee.emergency_contact_name ?? "",
    emergencyContactPhone: employee.emergency_contact_phone ?? "",
  });

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setFeedback({ type: "err", text: "Choose a document file first." });
      return;
    }
    setUploading(true);
    setFeedback(null);
    const fd = new FormData();
    fd.append("employeeId", employee.id);
    fd.append("docType", docType);
    fd.append("title", docTitle.trim() || selectedFile.name);
    fd.append("file", selectedFile);
    const res = await uploadEmployeeDocumentAction(fd);
    setUploading(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setDocTitle("");
    setSelectedFile(null);
    setFeedback({ type: "ok", text: "Document uploaded to private employee vault." });
    router.refresh();
  };

  const handleDeleteDoc = async (docId: string) => {
    setFeedback(null);
    const res = await deleteEmployeeDocumentAction({ docId, employeeId: employee.id });
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "Document deleted." });
    router.refresh();
  };

  const handleToggleRevealPii = async () => {
    if (revealedPii) {
      setRevealedPii(null);
      return;
    }
    setRevealing(true);
    setFeedback(null);
    const res = await revealEmployeeSensitivePiiAction({ employeeId: employee.id });
    setRevealing(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setRevealedPii(res.data);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    setFeedback(null);
    const res = await updateEmployeeAction({
      id: employee.id,
      branchId: editForm.branchId,
      profileId: employee.profile_id,
      fullName: editForm.fullName,
      email: editForm.email,
      personalEmail: editForm.personalEmail,
      phone: editForm.phone,
      departmentId: editForm.departmentId,
      designationId: editForm.designationId,
      shiftId: editForm.shiftId,
      joiningDate: editForm.joiningDate,
      employmentType: editForm.employmentType,
      status: editForm.status,
      baseSalaryInr: Number(editForm.baseSalaryInr || 0),
      bankName: editForm.bankName,
      bankAccountNumber: editForm.bankAccountNumber,
      ifscCode: editForm.ifscCode,
      aadhaarNumber: editForm.aadhaarNumber,
      uanNumber: editForm.uanNumber,
      city: editForm.city,
      emergencyContactName: editForm.emergencyContactName,
      emergencyContactPhone: editForm.emergencyContactPhone,
    });
    setSavingEdit(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setEditOpen(false);
    setRevealedPii(null);
    setEditForm((prev) => ({ ...prev, bankAccountNumber: "", aadhaarNumber: "" }));
    setFeedback({ type: "ok", text: "Employee profile & encrypted sensitive details updated." });
    router.refresh();
  };

  const handleSendPayslipEmail = async (runId: string) => {
    setSendingRunId(runId);
    setFeedback(null);
    const res = await sendPayslipEmailAction({ runId });
    setSendingRunId(null);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: res.data.status === "sent" || res.data.status === "already_sent" ? "ok" : "err",
      text: res.data.message,
    });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${employee.full_name} (${employee.employee_code})`}
        description={`${employee.designation} · ${employee.department_name} · ${employee.branch_name ?? "Branch"}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManageEmployees && (
              <Button type="button" variant="outline" onClick={() => setEditOpen(true)}>
                <Pencil className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Edit Profile & KYC
              </Button>
            )}
            <Link
              href="/hr/employees"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Directory
            </Link>
          </div>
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

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              Employment Profile
              <StatusBadge status={employee.status} />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Phone</span>
              <span className="font-medium text-slate-900">{employee.phone ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Work Email</span>
              <span className="font-medium text-slate-900">{employee.email ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Personal Email (Payslips)</span>
              <span className="font-medium text-slate-900">{employee.personal_email ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Joining Date</span>
              <DateTimeText value={employee.joining_date} mode="date" />
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Work Shift</span>
              <span className="font-medium text-slate-900">{employee.shift_name ?? "General"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Employment Type</span>
              <span className="font-medium capitalize text-slate-900">
                {employee.employment_type.replace("_", " ")}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">KYC & Banking (Protected)</CardTitle>
            {allowSensitive &&
              (employee.has_encrypted_aadhaar || employee.has_encrypted_bank_account) && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleToggleRevealPii}
                  disabled={revealing}
                >
                  {revealedPii ? (
                    <>
                      <EyeOff className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Hide
                    </>
                  ) : (
                    <>
                      <Eye className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      {revealing ? "Decrypting..." : "Reveal"}
                    </>
                  )}
                </Button>
              )}
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            {allowSensitive ? (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500">Aadhaar Number</span>
                  <span className="font-mono font-medium text-slate-900">
                    {revealedPii?.aadhaarFormatted ?? employee.aadhaar_masked ?? "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">PAN (Masked)</span>
                  <span className="font-mono font-medium text-slate-900">
                    {employee.pan_masked ?? "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Bank & A/C</span>
                  <span className="font-mono font-medium text-slate-900">
                    {employee.bank_name ? `${employee.bank_name} ` : ""}
                    {revealedPii?.bankAccountNumber
                      ? revealedPii.bankAccountNumber
                      : employee.bank_account_last4
                        ? `••••${employee.bank_account_last4}`
                        : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">IFSC / UAN</span>
                  <span className="font-mono text-slate-900">
                    {employee.ifsc_code ?? "—"} / {employee.uan_number ?? "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Emergency Contact</span>
                  <span className="text-right font-medium text-slate-900">
                    {employee.emergency_contact_name ?? "—"}{" "}
                    {employee.emergency_contact_phone ? `(${employee.emergency_contact_phone})` : ""}
                  </span>
                </div>
                <p className="flex items-center gap-1 rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Encrypted at rest (AES-256-GCM). Reveal events are audit logged.
                </p>
              </>
            ) : (
              <p className="rounded-md bg-slate-50 p-3 text-xs text-slate-500">
                Sensitive identity (Aadhaar), PAN, personal email, bank account, and emergency contact details require the{" "}
                <code>hr.employees.sensitive</code> permission.
              </p>
            )}

            <div className="border-t border-slate-100 pt-2.5">
              {allowSalary ? (
                salaryStructure ? (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Active Net Structure</span>
                    <span className="font-semibold text-emerald-700">
                      <CurrencyText value={salaryStructure.net_salary_inr} />
                    </span>
                  </div>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Base Monthly CTC</span>
                    <CurrencyText value={employee.base_salary_inr ?? 0} />
                  </div>
                )
              ) : (
                <p className="text-xs text-slate-400">Compensation data restricted.</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Leave Quotas (Current Year)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {leaveBalances.length === 0 ? (
              <p className="text-xs text-slate-500">No leave quotas provisioned yet.</p>
            ) : (
              leaveBalances.map((lb) => (
                <div key={lb.id} className="flex items-center justify-between border-b border-slate-100 pb-1.5 last:border-0">
                  <span className="text-slate-700">{lb.leave_type_name}</span>
                  <span className="font-medium text-slate-900">
                    {lb.remaining_days} / {lb.allocated_days} left
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Finalized Monthly Payslips & Email Delivery History */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Payslip History & Downloads</CardTitle>
            <p className="text-xs text-slate-500">
              Official PDF payslips are generated only from finalized payroll runs and emailed to personal email.
            </p>
          </div>
          <Link href="/hr/payslips" className="text-xs font-medium text-blue-700 hover:underline">
            All Payslips
          </Link>
        </CardHeader>
        <CardContent>
          {payslips.length === 0 ? (
            <p className="text-sm text-slate-500">No finalized payslips issued for this employee yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {payslips.map((slip) => (
                <div
                  key={slip.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-blue-600" aria-hidden="true" />
                      <span className="font-mono font-semibold text-slate-900">
                        {slip.payslip_number}
                      </span>
                      <span className="text-xs text-slate-500">· {slip.month_year}</span>
                      <StatusBadge status={slip.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Net Pay: <strong className="text-emerald-700"><CurrencyText value={slip.net_pay_inr} /></strong>
                      {" · "}
                      Email Status:{" "}
                      <span className="font-medium">
                        {slip.email_status ? slip.email_status.replace(/_/g, " ") : "not sent yet"}
                      </span>
                      {slip.email_sent_at && (
                        <>
                          {" "}
                          (<DateTimeText value={slip.email_sent_at} mode="datetime" />)
                        </>
                      )}
                      {slip.email_error && (
                        <span className="ml-1 text-rose-600">· {slip.email_error}</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(slip.status === "approved" || slip.status === "paid") && (
                      <a
                        href={`/api/hr/payslips/${slip.id}/pdf`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download PDF
                      </a>
                    )}
                    {canManageEmployees &&
                      (slip.status === "approved" || slip.status === "paid") &&
                      slip.email_status !== "sent" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={sendingRunId === slip.id}
                          onClick={() => handleSendPayslipEmail(slip.id)}
                        >
                          {slip.email_status ? (
                            <RefreshCw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Mail className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {sendingRunId === slip.id
                            ? "Sending..."
                            : slip.email_status
                              ? "Retry Email"
                              : "Email Payslip"}
                        </Button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Private Employee Documents Vault</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canManageEmployees && (
            <form
              onSubmit={handleUpload}
              className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4 sm:items-end"
            >
              <div className="space-y-1">
                <label htmlFor="doc-type" className="text-xs font-medium text-slate-700">
                  Document Type
                </label>
                <select
                  id="doc-type"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm"
                >
                  <option value="offer_letter">Offer Letter</option>
                  <option value="id_proof">ID Proof</option>
                  <option value="pan_card">PAN Card</option>
                  <option value="bank_passbook">Bank Passbook</option>
                  <option value="qualification">Qualification</option>
                  <option value="experience_letter">Experience Letter</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="doc-title" className="text-xs font-medium text-slate-700">
                  Document Title
                </label>
                <Input
                  id="doc-title"
                  placeholder="e.g. Signed Offer Letter"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="doc-file" className="text-xs font-medium text-slate-700">
                  File (PDF/Image, max 10MB)
                </label>
                <input
                  id="doc-file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-slate-900 file:px-2.5 file:py-1.5 file:text-xs file:font-medium file:text-white"
                />
              </div>
              <Button type="submit" disabled={uploading}>
                <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {uploading ? "Uploading..." : "Upload Document"}
              </Button>
            </form>
          )}

          {documents.length === 0 ? (
            <p className="text-sm text-slate-500">No private documents uploaded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {documents.map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{doc.title}</p>
                    <p className="text-xs text-slate-500">
                      {doc.doc_type.replace("_", " ")} · {(doc.file_size_bytes / 1024).toFixed(1)} KB ·{" "}
                      <DateTimeText value={doc.created_at} mode="datetime" />
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/employees/${employee.id}/documents/${doc.id}?download=1`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download (60s Signed URL)
                    </a>
                    {canManageEmployees && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleDeleteDoc(doc.id)}
                        aria-label={`Delete ${doc.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Employee Profile, Personal Email, Aadhaar & Banking */}
      <ModalDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit Employee — ${employee.employee_code}`}
        description="Leave Aadhaar or Bank Account blank to keep the existing encrypted value unchanged."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="edit-name" className="text-xs font-medium text-slate-700">
                Full Name
              </label>
              <Input
                id="edit-name"
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-phone" className="text-xs font-medium text-slate-700">
                Phone
              </label>
              <Input
                id="edit-phone"
                required
                value={editForm.phone}
                onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-email" className="text-xs font-medium text-slate-700">
                Work Email
              </label>
              <Input
                id="edit-email"
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-personal-email" className="text-xs font-medium text-slate-700">
                Personal Email (Payslip Delivery)
              </label>
              <Input
                id="edit-personal-email"
                type="email"
                placeholder="employee@gmail.com"
                value={editForm.personalEmail}
                onChange={(e) => setEditForm((p) => ({ ...p, personalEmail: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-aadhaar" className="text-xs font-medium text-slate-700">
                Update Aadhaar Number (12 digits)
              </label>
              <Input
                id="edit-aadhaar"
                placeholder={employee.aadhaar_masked ?? "1234 5678 9012"}
                maxLength={14}
                value={editForm.aadhaarNumber}
                onChange={(e) => setEditForm((p) => ({ ...p, aadhaarNumber: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-bank" className="text-xs font-medium text-slate-700">
                Bank Name
              </label>
              <Input
                id="edit-bank"
                value={editForm.bankName}
                onChange={(e) => setEditForm((p) => ({ ...p, bankName: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-acct" className="text-xs font-medium text-slate-700">
                Update Bank Account Number
              </label>
              <Input
                id="edit-acct"
                placeholder={employee.bank_account_last4 ? `••••${employee.bank_account_last4}` : "Enter full A/C"}
                value={editForm.bankAccountNumber}
                onChange={(e) => setEditForm((p) => ({ ...p, bankAccountNumber: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-ifsc" className="text-xs font-medium text-slate-700">
                IFSC Code
              </label>
              <Input
                id="edit-ifsc"
                maxLength={11}
                placeholder="HDFC0001234"
                value={editForm.ifscCode}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))
                }
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? "Saving..." : "Save Employee Profile"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
