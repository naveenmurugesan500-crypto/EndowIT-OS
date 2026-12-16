"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { History, Pencil, Plus } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BatchOption } from "@/modules/academics/batches/queries";
import {
  ENROLLMENT_PAYMENT_STATUSES,
  ENROLLMENT_STATUSES,
} from "@/modules/academics/constants";
import type { CourseOption } from "@/modules/academics/courses/queries";
import {
  createEnrollmentAction,
  fetchEnrollmentHistoryAction,
  updateEnrollmentStatusAction,
} from "@/modules/academics/enrollments/actions";
import type {
  EnrollmentHistoryRow,
  EnrollmentListRow,
} from "@/modules/academics/enrollments/queries";
import {
  createEnrollmentSchema,
  updateEnrollmentStatusSchema,
  type CreateEnrollmentInput,
  type UpdateEnrollmentStatusInput,
} from "@/modules/academics/enrollments/schemas";
import type { StudentOption } from "@/modules/academics/students/queries";

interface EnrollmentsManagerProps {
  rows: EnrollmentListRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  courseFilter: string;
  batchFilter: string;
  statusFilter: string;
  paymentFilter: string;
  students: StudentOption[];
  batches: BatchOption[];
  courses: CourseOption[];
  summary: {
    total: number;
    active: number;
    cancelledOrDropped: number;
    netBillableInr: number;
  };
  canManage: boolean;
}

export function EnrollmentsManager({
  rows,
  totalCount,
  page,
  pageSize,
  search,
  courseFilter,
  batchFilter,
  statusFilter,
  paymentFilter,
  students,
  batches,
  courses,
  summary,
  canManage,
}: EnrollmentsManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingRow, setEditingRow] = React.useState<EnrollmentListRow | null>(null);
  const [historyRow, setHistoryRow] = React.useState<EnrollmentListRow | null>(null);
  const [historyItems, setHistoryItems] = React.useState<EnrollmentHistoryRow[]>([]);
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const firstBatch = batches[0];

  const createForm = useForm<CreateEnrollmentInput>({
    resolver: zodResolver(createEnrollmentSchema) as never,
    defaultValues: {
      studentId: students[0]?.id ?? "",
      batchId: firstBatch?.id ?? "",
      totalFeeInr: firstBatch?.course_fee_inr ?? 0,
      discountInr: 0,
      discountReason: "",
      invoiceReference: "",
      paymentStatus: "pending",
      enrolledOn: getISTTodayISO(),
      notes: "",
    },
  });

  const watchedBatchId = useWatch({ control: createForm.control, name: "batchId" });
  const watchedFee = useWatch({ control: createForm.control, name: "totalFeeInr" });
  const watchedDiscount = useWatch({ control: createForm.control, name: "discountInr" });
  const netPayablePreview = Math.max(Number(watchedFee || 0) - Number(watchedDiscount || 0), 0);

  const editForm = useForm<UpdateEnrollmentStatusInput>({
    resolver: zodResolver(updateEnrollmentStatusSchema) as never,
    defaultValues: {
      enrollmentId: "",
      status: "active",
      paymentStatus: "pending",
      invoiceReference: "",
      reason: "",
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
    const defaultBatch = batches[0];
    createForm.reset({
      studentId: students[0]?.id ?? "",
      batchId: defaultBatch?.id ?? "",
      totalFeeInr: defaultBatch?.course_fee_inr ?? 0,
      discountInr: 0,
      discountReason: "",
      invoiceReference: "",
      paymentStatus: "pending",
      enrolledOn: getISTTodayISO(),
      notes: "",
    });
    setCreateOpen(true);
  };

  const handleBatchSelectionChange = (batchId: string) => {
    createForm.setValue("batchId", batchId);
    const matched = batches.find((b) => b.id === batchId);
    if (matched) {
      createForm.setValue("totalFeeInr", matched.course_fee_inr);
    }
  };

  const openEditModal = (row: EnrollmentListRow) => {
    setEditingRow(row);
    setServerError(null);
    editForm.reset({
      enrollmentId: row.id,
      status: row.status,
      paymentStatus: row.payment_status as UpdateEnrollmentStatusInput["paymentStatus"],
      invoiceReference: row.invoice_reference ?? "",
      reason: "",
    });
  };

  const openHistoryModal = async (row: EnrollmentListRow) => {
    setHistoryRow(row);
    setHistoryItems([]);
    setHistoryLoading(true);
    const res = await fetchEnrollmentHistoryAction(row.id);
    setHistoryLoading(false);
    if (res.ok) {
      setHistoryItems(res.data);
    } else {
      setFeedback({ type: "err", message: res.error });
    }
  };

  const onCreateSubmit = createForm.handleSubmit(async (values) => {
    setServerError(null);
    const res = await createEnrollmentAction(values);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    setCreateOpen(false);
    setFeedback({ type: "ok", message: "Student enrolled into batch successfully." });
    router.refresh();
  });

  const onEditSubmit = editForm.handleSubmit(async (values) => {
    setServerError(null);
    const res = await updateEnrollmentStatusAction(values);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    setEditingRow(null);
    setFeedback({ type: "ok", message: "Enrollment updated successfully." });
    router.refresh();
  });

  const columns: DataTableColumn<EnrollmentListRow>[] = [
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
          <div className="text-xs text-slate-500">{row.branch_name ?? "—"}</div>
        </div>
      ),
    },
    {
      key: "course_batch",
      header: "Course & Batch",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-900">{row.course_title ?? "—"}</div>
          <Link href={`/batches/${row.batch_id}`} className="text-blue-600 hover:underline">
            {row.batch_code} — {row.batch_name}
          </Link>
        </div>
      ),
    },
    {
      key: "enrolled_on",
      header: "Enrolled (IST)",
      cell: (row) => <DateTimeText value={row.enrolled_on} className="text-xs text-slate-700" />,
    },
    {
      key: "fee",
      header: "Fee & Discount",
      align: "right",
      cell: (row) => (
        <div className="text-xs">
          <div className="text-slate-700">
            <CurrencyText value={row.total_fee_inr} />
          </div>
          {row.discount_inr > 0 ? (
            <div className="text-emerald-700">
              -<CurrencyText value={row.discount_inr} />
              {row.discount_reason ? ` (${row.discount_reason})` : ""}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "payable",
      header: "Payable",
      align: "right",
      cell: (row) => (
        <span className="font-semibold text-slate-900">
          <CurrencyText value={row.net_fee_inr} />
        </span>
      ),
    },
    {
      key: "billing",
      header: "Finance Hook",
      cell: (row) => (
        <div className="flex flex-col gap-1">
          <StatusBadge status={row.payment_status} />
          {row.invoice_reference ? (
            <Link
              href={`/finance/invoices?q=${encodeURIComponent(row.invoice_reference)}`}
              className="font-mono text-[11px] text-blue-600 hover:underline"
            >
              {row.invoice_reference}
            </Link>
          ) : row.net_fee_inr > 0 && row.status !== "cancelled" && row.status !== "dropped" ? (
            <Link
              href={`/finance/invoices?enrollmentId=${row.id}`}
              className="text-[11px] font-medium text-blue-600 hover:underline"
            >
              Generate Invoice
            </Link>
          ) : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Enrollment",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Enrollment history for ${row.student_name}`}
            onClick={() => openHistoryModal(row)}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          {canManage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Update enrollment for ${row.student_name}`}
              onClick={() => openEditModal(row)}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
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
            <CardTitle className="text-xs font-medium text-slate-500">Total Enrollments</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-900">{summary.total}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Active Seats</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-700">{summary.active}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Cancelled / Dropped</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-700">
            {summary.cancelledOrDropped}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Net Billable Tuition</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-blue-700">
            <CurrencyText value={summary.netBillableInr} />
          </CardContent>
        </Card>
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter by course"
            value={courseFilter}
            onChange={(e) => pushQuery({ courseId: e.target.value, page: 1 })}
            className="w-44"
          >
            <option value="all">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by batch"
            value={batchFilter}
            onChange={(e) => pushQuery({ batchId: e.target.value, page: 1 })}
            className="w-44"
          >
            <option value="all">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by enrollment status"
            value={statusFilter}
            onChange={(e) => pushQuery({ status: e.target.value, page: 1 })}
            className="w-36"
          >
            <option value="all">All Statuses</option>
            {ENROLLMENT_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by payment status"
            value={paymentFilter}
            onChange={(e) => pushQuery({ paymentStatus: e.target.value, page: 1 })}
            className="w-40"
          >
            <option value="all">All Billing States</option>
            {ENROLLMENT_PAYMENT_STATUSES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </div>

        {canManage ? (
          <Button
            type="button"
            onClick={openCreateModal}
            disabled={students.length === 0 || batches.length === 0}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Enroll Student
          </Button>
        ) : null}
      </div>

      <DataTable
        caption="EndowIT Academy Course Enrollments"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search student ID, name, phone, invoice ref..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No course enrollments match the selected filters."
      />

      {/* Create Enrollment Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Enroll Student in Batch"
        description="Locks batch capacity transactionally, snapshots course fee in INR, and prepares Finance invoice linkage."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={onCreateSubmit} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="enr-student">Student *</Label>
              <Select id="enr-student" {...createForm.register("studentId")}>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.student_code} — {s.full_name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="enr-batch">Target Batch *</Label>
              <Select
                id="enr-batch"
                value={watchedBatchId}
                onChange={(e) => handleBatchSelectionChange(e.target.value)}
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name} ({b.enrolled_count}/{b.capacity} seats)
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="enr-fee">Course Fee Snapshot (₹) *</Label>
              <Input
                id="enr-fee"
                type="number"
                step="0.01"
                min={0}
                {...createForm.register("totalFeeInr", { valueAsNumber: true })}
              />
            </div>

            <div>
              <Label htmlFor="enr-discount">Discount (₹)</Label>
              <Input
                id="enr-discount"
                type="number"
                step="0.01"
                min={0}
                {...createForm.register("discountInr", { valueAsNumber: true })}
              />
              {createForm.formState.errors.discountInr ? (
                <p className="mt-1 text-xs text-red-600">
                  {createForm.formState.errors.discountInr.message}
                </p>
              ) : null}
            </div>

            <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
              <p className="text-[11px] font-medium text-blue-700">Final Payable Amount</p>
              <p className="mt-0.5 text-lg font-bold text-blue-900">
                <CurrencyText value={netPayablePreview} />
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="enr-disc-reason">Discount Reason</Label>
              <Input
                id="enr-disc-reason"
                placeholder="Scholarship / Early bird"
                {...createForm.register("discountReason")}
              />
              {createForm.formState.errors.discountReason ? (
                <p className="mt-1 text-xs text-red-600">
                  {createForm.formState.errors.discountReason.message}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="enr-invoice-ref">Invoice Reference (Optional)</Label>
              <Input
                id="enr-invoice-ref"
                placeholder="INV-2026-..."
                {...createForm.register("invoiceReference")}
              />
            </div>

            <div>
              <Label htmlFor="enr-pay-status">Payment Status *</Label>
              <Select id="enr-pay-status" {...createForm.register("paymentStatus")}>
                {ENROLLMENT_PAYMENT_STATUSES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="enr-date">Enrollment Date (IST)</Label>
              <Input id="enr-date" type="date" {...createForm.register("enrolledOn")} />
            </div>
            <div>
              <Label htmlFor="enr-notes">Counseling / Admission Notes</Label>
              <Input id="enr-notes" placeholder="Installment plan / batch preference" {...createForm.register("notes")} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createForm.formState.isSubmitting}>
              {createForm.formState.isSubmitting ? "Enrolling..." : "Confirm Enrollment"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Update / Cancel Enrollment Modal */}
      <ModalDialog
        open={Boolean(editingRow)}
        onClose={() => setEditingRow(null)}
        title={
          editingRow
            ? `Manage Enrollment — ${editingRow.student_code} (${editingRow.batch_code})`
            : "Update Enrollment"
        }
        description="Update enrollment lifecycle, Finance billing hook, or cancel with an audited reason."
      >
        <form onSubmit={onEditSubmit} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="edit-enr-status">Enrollment Status *</Label>
              <Select id="edit-enr-status" {...editForm.register("status")}>
                {ENROLLMENT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-enr-pay">Payment Status *</Label>
              <Select id="edit-enr-pay" {...editForm.register("paymentStatus")}>
                {ENROLLMENT_PAYMENT_STATUSES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="edit-enr-inv">Invoice Reference</Label>
            <Input
              id="edit-enr-inv"
              placeholder="INV-2026-0001"
              {...editForm.register("invoiceReference")}
            />
          </div>

          <div>
            <Label htmlFor="edit-enr-reason">Reason (Mandatory for Cancelled / Dropped)</Label>
            <Textarea
              id="edit-enr-reason"
              rows={2}
              placeholder="Reason for status or billing update"
              {...editForm.register("reason")}
            />
            {editForm.formState.errors.reason ? (
              <p className="mt-1 text-xs text-red-600">{editForm.formState.errors.reason.message}</p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={() => setEditingRow(null)}>
              Close
            </Button>
            <Button type="submit" disabled={editForm.formState.isSubmitting}>
              {editForm.formState.isSubmitting ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Enrollment Audit History Modal */}
      <ModalDialog
        open={Boolean(historyRow)}
        onClose={() => setHistoryRow(null)}
        title={
          historyRow ? `Enrollment History — ${historyRow.student_name}` : "Enrollment History"
        }
        description={historyRow ? `${historyRow.course_title ?? ""} (${historyRow.batch_code})` : ""}
      >
        {historyLoading ? (
          <p className="py-6 text-center text-sm text-slate-500">Loading audit trail...</p>
        ) : historyItems.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No history recorded yet.</p>
        ) : (
          <ul className="max-h-80 space-y-2.5 overflow-y-auto">
            {historyItems.map((h) => (
              <li
                key={h.id}
                className="rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={h.action} />
                  <DateTimeText value={h.created_at} mode="datetime" className="text-slate-500" />
                </div>
                {h.reason ? <p className="mt-1 text-slate-700">Reason: {h.reason}</p> : null}
                <p className="mt-1 text-slate-500">Actor: {h.actor_name}</p>
              </li>
            ))}
          </ul>
        )}
      </ModalDialog>
    </div>
  );
}
