"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Ban, CreditCard, Download, Eye, FileMinus2, Mail, Plus, Trash2 } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BranchOption } from "@/modules/academics/branches/queries";
import type { StudentOption } from "@/modules/academics/students/queries";
import {
  createServiceInvoiceAction,
  createStandaloneInvoiceAction,
  generateEnrollmentInvoiceAction,
  issueCreditNoteAction,
  sendInvoiceEmailAction,
  voidInvoiceAction,
} from "@/modules/finance/invoices/actions";
import type {
  CreditNoteRecord,
  InvoiceRecord,
  UninvoicedEnrollmentOption,
} from "@/modules/finance/invoices/queries";
import {
  computeGSTSplit,
  DEFAULT_EDU_SAC_CODE,
  type GstSupplyType,
  type GstTaxMode,
} from "@/modules/finance/utils";

interface InvoicesClientProps {
  rows: InvoiceRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  creditNotes: CreditNoteRecord[];
  uninvoicedEnrollments: UninvoicedEnrollmentOption[];
  students: StudentOption[];
  branches: BranchOption[];
  canManage: boolean;
  canCollect: boolean;
  canVoid: boolean;
  canEmail?: boolean;
  initialEnrollmentId?: string;
}

interface ServiceItemDraft {
  description: string;
  sacCode: string;
  quantity: string;
  unitPriceInr: string;
  discountInr: string;
  taxRatePct: string;
}

export function InvoicesClient({
  rows,
  totalCount,
  page,
  pageSize,
  creditNotes,
  uninvoicedEnrollments,
  students,
  branches,
  canManage,
  canCollect,
  canVoid,
  canEmail = false,
  initialEnrollmentId,
}: InvoicesClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [search, setSearch] = React.useState(searchParams.get("q") ?? "");
  const [branchFilter, setBranchFilter] = React.useState(searchParams.get("branchId") ?? "");
  const [statusFilter, setStatusFilter] = React.useState(searchParams.get("status") ?? "");

  const [enrModalOpen, setEnrModalOpen] = React.useState(
    Boolean(initialEnrollmentId && canManage && uninvoicedEnrollments.some((e) => e.id === initialEnrollmentId))
  );
  const [miscModalOpen, setMiscModalOpen] = React.useState(false);
  const [serviceModalOpen, setServiceModalOpen] = React.useState(false);
  const [serviceType, setServiceType] = React.useState<
    "tuition" | "admission" | "certification" | "service" | "misc"
  >("service");
  const [servicePaymentTerms, setServicePaymentTerms] = React.useState(
    "Payment due within 7 days of invoice issue."
  );
  const [serviceItems, setServiceItems] = React.useState<ServiceItemDraft[]>([
    {
      description: "Admission & Registration Fee",
      sacCode: DEFAULT_EDU_SAC_CODE,
      quantity: "1",
      unitPriceInr: "5000",
      discountInr: "0",
      taxRatePct: "18",
    },
  ]);
  const [emailingId, setEmailingId] = React.useState<string | null>(null);

  const [selectedEnrollmentId, setSelectedEnrollmentId] = React.useState(
    initialEnrollmentId ?? uninvoicedEnrollments[0]?.id ?? ""
  );
  const [issueDate, setIssueDate] = React.useState(getISTTodayISO());
  const [dueDate, setDueDate] = React.useState(getISTTodayISO());
  const [taxMode, setTaxMode] = React.useState<GstTaxMode>("inclusive");
  const [gstType, setGstType] = React.useState<GstSupplyType>("intra_state");
  const [taxRatePct, setTaxRatePct] = React.useState("18");
  const [sacCode, setSacCode] = React.useState(DEFAULT_EDU_SAC_CODE);
  const [placeOfSupply, setPlaceOfSupply] = React.useState("Karnataka");
  const [studentGstin, setStudentGstin] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const [miscStudentId, setMiscStudentId] = React.useState(students[0]?.id ?? "");
  const [miscDescription, setMiscDescription] = React.useState("");
  const [miscAmount, setMiscAmount] = React.useState("");

  const [viewInvoice, setViewInvoice] = React.useState<InvoiceRecord | null>(null);
  const [cnTarget, setCnTarget] = React.useState<InvoiceRecord | null>(null);
  const [cnAmount, setCnAmount] = React.useState("");
  const [cnReason, setCnReason] = React.useState("");

  const [voidTarget, setVoidTarget] = React.useState<InvoiceRecord | null>(null);
  const [voidReason, setVoidReason] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const selectedEnrollment = React.useMemo(
    () => uninvoicedEnrollments.find((e) => e.id === selectedEnrollmentId) ?? null,
    [uninvoicedEnrollments, selectedEnrollmentId]
  );

  const enrTaxPreview = React.useMemo(() => {
    return computeGSTSplit({
      amountInr: selectedEnrollment?.net_fee_inr ?? 0,
      taxRatePct: Number(taxRatePct || 0),
      taxMode,
      gstType,
    });
  }, [selectedEnrollment, taxRatePct, taxMode, gstType]);

  const miscTaxPreview = React.useMemo(() => {
    return computeGSTSplit({
      amountInr: Number(miscAmount || 0),
      taxRatePct: Number(taxRatePct || 0),
      taxMode,
      gstType,
    });
  }, [miscAmount, taxRatePct, taxMode, gstType]);

  const servicePreview = React.useMemo(() => {
    let subtotalInr = 0;
    let taxInr = 0;
    let totalInr = 0;
    for (const item of serviceItems) {
      const qty = Math.max(1, Number(item.quantity || 1));
      const unit = Math.max(0, Number(item.unitPriceInr || 0));
      const disc = Math.max(0, Number(item.discountInr || 0));
      const net = Math.max(0, qty * unit - disc);
      const split = computeGSTSplit({
        amountInr: net,
        taxRatePct: Number(item.taxRatePct || 0),
        taxMode,
        gstType,
      });
      subtotalInr += split.subtotalInr;
      taxInr += split.taxInr;
      totalInr += split.totalInr;
    }
    return { subtotalInr, taxInr, totalInr };
  }, [serviceItems, taxMode, gstType]);

  const totals = React.useMemo(() => {
    let billed = 0;
    let outstanding = 0;
    for (const r of rows) {
      if (r.status !== "void") {
        billed += r.total_inr;
        outstanding += r.balance_inr;
      }
    }
    return {
      billed,
      outstanding,
      cnTotal: creditNotes.reduce((s, c) => s + c.total_inr, 0),
    };
  }, [rows, creditNotes]);

  const pushQuery = (updates: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined || v === "") params.delete(k);
      else params.set(k, String(v));
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  const handleOpenEnrollmentInvoice = () => {
    const first = uninvoicedEnrollments[0];
    setSelectedEnrollmentId(first?.id ?? "");
    setIssueDate(getISTTodayISO());
    setDueDate(getISTTodayISO());
    setTaxMode("inclusive");
    setGstType("intra_state");
    setTaxRatePct("18");
    setSacCode(first?.branch_default_sac ?? DEFAULT_EDU_SAC_CODE);
    setPlaceOfSupply(first?.branch_state_name ?? "Karnataka");
    setStudentGstin("");
    setNotes("");
    setFormError(null);
    setEnrModalOpen(true);
  };

  const handleOpenMiscInvoice = () => {
    setMiscStudentId(students[0]?.id ?? "");
    setMiscDescription("");
    setMiscAmount("");
    setIssueDate(getISTTodayISO());
    setDueDate(getISTTodayISO());
    setTaxMode("inclusive");
    setGstType("intra_state");
    setTaxRatePct("18");
    setSacCode(DEFAULT_EDU_SAC_CODE);
    setNotes("");
    setFormError(null);
    setMiscModalOpen(true);
  };

  const handleOpenServiceInvoice = () => {
    setMiscStudentId(students[0]?.id ?? "");
    setServiceType("admission");
    setIssueDate(getISTTodayISO());
    setDueDate(getISTTodayISO());
    setTaxMode("inclusive");
    setGstType("intra_state");
    setPlaceOfSupply("Karnataka");
    setStudentGstin("");
    setServicePaymentTerms("Payment due within 7 days of issue.");
    setNotes("");
    setServiceItems([
      {
        description: "Admission & Onboarding Fee",
        sacCode: DEFAULT_EDU_SAC_CODE,
        quantity: "1",
        unitPriceInr: "5000",
        discountInr: "0",
        taxRatePct: "18",
      },
    ]);
    setFormError(null);
    setServiceModalOpen(true);
  };

  const submitServiceInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await createServiceInvoiceAction({
      studentId: miscStudentId,
      invoiceType: serviceType,
      issueDate,
      dueDate,
      taxMode,
      gstType,
      placeOfSupply,
      studentGstin,
      paymentTerms: servicePaymentTerms,
      notes,
      items: serviceItems.map((it) => ({
        description: it.description,
        sacCode: it.sacCode || DEFAULT_EDU_SAC_CODE,
        quantity: Number(it.quantity || 1),
        unitPriceInr: Number(it.unitPriceInr || 0),
        discountInr: Number(it.discountInr || 0),
        taxRatePct: Number(it.taxRatePct || 0),
      })),
    });
    setSaving(false);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    setServiceModalOpen(false);
    setFeedback({
      type: "ok",
      message: `Created itemized Tax Invoice ${res.data.invoiceNumber} and posted double-entry revenue to General Ledger.`,
    });
    router.refresh();
  };

  const handleEmailInvoice = async (invoiceId: string) => {
    setEmailingId(invoiceId);
    const res = await sendInvoiceEmailAction({ invoiceId });
    setEmailingId(null);
    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }
    setFeedback({
      type: res.data.status === "sent" || res.data.status === "already_sent" ? "ok" : "err",
      message: res.data.message,
    });
    router.refresh();
  };

  const submitEnrollmentInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await generateEnrollmentInvoiceAction({
      enrollmentId: selectedEnrollmentId,
      issueDate,
      dueDate,
      taxMode,
      gstType,
      taxRatePct: Number(taxRatePct || 0),
      sacCode,
      placeOfSupply,
      studentGstin,
      notes,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setEnrModalOpen(false);
    setFeedback({
      type: "ok",
      message: `Generated tuition invoice ${res.data.invoiceNumber} and posted double-entry revenue recognition to GL.`,
    });
    router.refresh();
  };

  const submitMiscInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await createStandaloneInvoiceAction({
      studentId: miscStudentId,
      description: miscDescription,
      amountInr: Number(miscAmount || 0),
      issueDate,
      dueDate,
      taxMode,
      gstType,
      taxRatePct: Number(taxRatePct || 0),
      sacCode,
      notes,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setMiscModalOpen(false);
    setFeedback({
      type: "ok",
      message: `Created standalone invoice ${res.data.invoiceNumber}.`,
    });
    router.refresh();
  };

  const submitCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cnTarget) return;
    setFormError(null);
    setSaving(true);
    const res = await issueCreditNoteAction({
      invoiceId: cnTarget.id,
      amountInr: Number(cnAmount || 0),
      reason: cnReason,
      issueDate: getISTTodayISO(),
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setCnTarget(null);
    setFeedback({
      type: "ok",
      message: `Issued credit note ${res.data.creditNoteNumber} against ${cnTarget.invoice_number}.`,
    });
    router.refresh();
  };

  const submitVoidInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    setFormError(null);
    setSaving(true);
    const res = await voidInvoiceAction({
      invoiceId: voidTarget.id,
      reason: voidReason,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setVoidTarget(null);
    setFeedback({
      type: "ok",
      message: `Voided invoice ${res.data.invoiceNumber} and posted GL reversal.`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<InvoiceRecord>[] = [
    {
      key: "number",
      header: "Invoice #",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">
            {row.invoice_number}
          </span>
          <div className="text-xs text-slate-500">
            <DateTimeText value={row.issue_date} mode="date" /> · Due{" "}
            <DateTimeText value={row.due_date} mode="date" />
          </div>
        </div>
      ),
    },
    {
      key: "student",
      header: "Student & Branch",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.student_name}</div>
          <div className="text-xs text-slate-500">
            {row.student_code} · {row.branch_code}
          </div>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type & SAC",
      cell: (row) => (
        <div className="text-xs">
          <Badge variant="default" className="uppercase">
            {row.invoice_type}
          </Badge>
          <div className="mt-0.5 font-mono text-slate-500">SAC {row.sac_code}</div>
        </div>
      ),
    },
    {
      key: "tax",
      header: "GST",
      align: "right",
      cell: (row) => (
        <div className="text-xs">
          <CurrencyText value={row.tax_inr} className="font-mono text-slate-800" />
          <div className="text-slate-500">
            {row.gst_type === "exempt"
              ? "Exempt"
              : row.gst_type === "inter_state"
                ? `IGST ${row.tax_rate_pct}%`
                : `CGST+SGST ${row.tax_rate_pct}%`}
          </div>
        </div>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      cell: (row) => (
        <CurrencyText value={row.total_inr} className="font-mono text-sm font-semibold text-slate-900" />
      ),
    },
    {
      key: "balance",
      header: "Balance Due",
      align: "right",
      cell: (row) => (
        <div>
          <CurrencyText
            value={row.balance_inr}
            className={
              row.balance_inr > 0
                ? "font-mono text-sm font-semibold text-amber-700"
                : "font-mono text-sm font-semibold text-emerald-700"
            }
          />
          {row.credited_inr > 0 ? (
            <div className="text-[11px] text-slate-500">
              CN: <CurrencyText value={row.credited_inr} />
            </div>
          ) : null}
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
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Link
            href={`/finance/invoices/${row.id}`}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Preview
          </Link>
          <a
            href={`/api/finance/invoices/${row.id}/pdf`}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            PDF
          </a>
          {canEmail && row.status !== "void" && row.status !== "draft" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={emailingId === row.id}
              onClick={() => handleEmailInvoice(row.id)}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {emailingId === row.id ? "..." : "Email"}
            </Button>
          ) : null}
          {canCollect && row.balance_inr > 0 && row.status !== "void" && row.status !== "draft" ? (
            <Link
              href={`/finance/payments?studentId=${row.student_id}&invoiceId=${row.id}`}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
            >
              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              Collect
            </Link>
          ) : null}
          {canManage && row.balance_inr > 0 && row.status !== "void" && row.status !== "draft" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setCnTarget(row);
                setCnAmount(String(row.balance_inr));
                setCnReason("");
                setFormError(null);
              }}
            >
              <FileMinus2 className="h-3.5 w-3.5" aria-hidden="true" />
              Credit Note
            </Button>
          ) : null}
          {canVoid && row.paid_inr === 0 && row.credited_inr === 0 && row.status !== "void" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setVoidTarget(row);
                setVoidReason("");
                setFormError(null);
              }}
            >
              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
              Void
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const cnColumns: DataTableColumn<CreditNoteRecord>[] = [
    {
      key: "cn",
      header: "Credit Note #",
      cell: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">
            {r.credit_note_number}
          </span>
          <div className="text-xs text-slate-500">
            <DateTimeText value={r.issue_date} mode="date" /> · {r.branch_code}
          </div>
        </div>
      ),
    },
    {
      key: "inv",
      header: "Invoice & Student",
      cell: (r) => (
        <div>
          <div className="font-mono text-xs font-medium text-slate-800">{r.invoice_number}</div>
          <div className="text-xs text-slate-600">
            {r.student_name} ({r.student_code})
          </div>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      cell: (r) => <span className="text-sm text-slate-700">{r.reason}</span>,
    },
    {
      key: "total",
      header: "Credit Total",
      align: "right",
      cell: (r) => (
        <CurrencyText value={r.total_inr} className="font-mono text-sm font-semibold text-slate-900" />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Invoicing & Credit Notes"
        description="Tax-compliant tuition and fee invoicing with double-revenue prevention, automatic GL recognition, and GST credit notes."
        actions={
          canManage ? (
            <>
              <Button type="button" variant="outline" onClick={handleOpenServiceInvoice}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Service Invoice
              </Button>
              <Button type="button" variant="outline" onClick={handleOpenMiscInvoice}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Quick Fee
              </Button>
              <Button type="button" onClick={handleOpenEnrollmentInvoice}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Invoice Enrollment ({uninvoicedEnrollments.length})
              </Button>
            </>
          ) : null
        }
      />

      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Page Billed Volume (Non-Void)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={totals.billed} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Page Outstanding Balance
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-700">
              <CurrencyText value={totals.outstanding} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Credit Notes Issued
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={totals.cnTotal} />
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="min-w-44">
          <Label htmlFor="inv-branch-filter">Branch</Label>
          <Select
            id="inv-branch-filter"
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              pushQuery({ branchId: e.target.value, page: 1 });
            }}
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-40">
          <Label htmlFor="inv-status-filter">Status</Label>
          <Select
            id="inv-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              pushQuery({ status: e.target.value, page: 1 });
            }}
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="paid">Paid</option>
            <option value="overdue">Overdue</option>
            <option value="void">Void</option>
          </Select>
        </div>
        <Button
          type="button"
          variant="outline"
          className="ml-auto"
          onClick={() => pushQuery({ q: search.trim(), page: 1 })}
        >
          Apply Search
        </Button>
      </div>

      <DataTable
        caption="Student Invoices Register"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search invoice number or notes..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No student invoices generated yet."
      />

      {creditNotes.length > 0 ? (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Recent Credit Notes</h2>
          <DataTable
            caption="Student Credit Notes"
            columns={cnColumns}
            rows={creditNotes}
            rowKey={(r) => r.id}
            emptyMessage="No credit notes issued."
          />
        </div>
      ) : null}

      {/* Enrollment Invoice Modal */}
      <ModalDialog
        open={enrModalOpen}
        onClose={() => setEnrModalOpen(false)}
        title="Generate Enrollment Tuition Invoice"
        description="Creates an official GST invoice for an uninvoiced course enrollment and posts DR Accounts Receivable / CR Tuition Revenue + Output GST."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={submitEnrollmentInvoice} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          {uninvoicedEnrollments.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              All active enrollments with positive net fees already have invoices generated. Create a new enrollment in Academics first, or issue a Misc Fee Invoice instead.
            </p>
          ) : (
            <>
              <div>
                <Label htmlFor="inv-enr-select">Uninvoiced Enrollment *</Label>
                <Select
                  id="inv-enr-select"
                  required
                  value={selectedEnrollmentId}
                  onChange={(e) => {
                    const next = uninvoicedEnrollments.find((x) => x.id === e.target.value);
                    setSelectedEnrollmentId(e.target.value);
                    if (next) {
                      setSacCode(next.branch_default_sac);
                      setPlaceOfSupply(next.branch_state_name);
                    }
                  }}
                >
                  {uninvoicedEnrollments.map((enr) => (
                    <option key={enr.id} value={enr.id}>
                      {enr.student_name} ({enr.student_code}) — {enr.course_code} [{enr.batch_code}] · Net ₹{enr.net_fee_inr.toFixed(2)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="inv-issue-date">Issue Date (IST) *</Label>
                  <Input
                    id="inv-issue-date"
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="inv-due-date">Due Date (IST) *</Label>
                  <Input
                    id="inv-due-date"
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="inv-sac">SAC Code *</Label>
                  <Input
                    id="inv-sac"
                    required
                    value={sacCode}
                    onChange={(e) => setSacCode(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="inv-tax-mode">Tax Mode *</Label>
                  <Select
                    id="inv-tax-mode"
                    value={taxMode}
                    onChange={(e) => setTaxMode(e.target.value as GstTaxMode)}
                  >
                    <option value="inclusive">GST Inclusive (Net = Total)</option>
                    <option value="exclusive">GST Exclusive (+Tax)</option>
                    <option value="exempt">GST Exempt (0%)</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="inv-gst-type">Supply Type *</Label>
                  <Select
                    id="inv-gst-type"
                    value={gstType}
                    onChange={(e) => setGstType(e.target.value as GstSupplyType)}
                  >
                    <option value="intra_state">Intra-State (CGST + SGST)</option>
                    <option value="inter_state">Inter-State (IGST)</option>
                    <option value="exempt">Exempt</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="inv-rate">GST Rate (%)</Label>
                  <Input
                    id="inv-rate"
                    type="number"
                    min="0"
                    max="28"
                    step="0.5"
                    value={taxRatePct}
                    onChange={(e) => setTaxRatePct(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="inv-pos">Place of Supply State</Label>
                  <Input
                    id="inv-pos"
                    value={placeOfSupply}
                    onChange={(e) => setPlaceOfSupply(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="inv-gstin">Student/Org GSTIN (Optional)</Label>
                  <Input
                    id="inv-gstin"
                    placeholder="29ABCDE1234F1Z5"
                    value={studentGstin}
                    onChange={(e) => setStudentGstin(e.target.value.toUpperCase())}
                  />
                </div>
              </div>

              <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-3 text-xs">
                <div className="font-semibold text-blue-950">GST & Accounting Preview</div>
                <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    Taxable: <strong><CurrencyText value={enrTaxPreview.subtotalInr} /></strong>
                  </div>
                  <div>
                    CGST: <strong><CurrencyText value={enrTaxPreview.cgstInr} /></strong>
                  </div>
                  <div>
                    SGST/IGST:{" "}
                    <strong>
                      <CurrencyText value={enrTaxPreview.sgstInr + enrTaxPreview.igstInr} />
                    </strong>
                  </div>
                  <div>
                    Invoice Total: <strong><CurrencyText value={enrTaxPreview.totalInr} /></strong>
                  </div>
                </div>
              </div>

              <div>
                <Label htmlFor="inv-notes">Invoice Notes</Label>
                <Textarea
                  id="inv-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setEnrModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving || !selectedEnrollmentId}>
                  {saving ? "Generating..." : "Generate & Post Invoice"}
                </Button>
              </div>
            </>
          )}
        </form>
      </ModalDialog>

      {/* Misc Fee Invoice Modal */}
      <ModalDialog
        open={miscModalOpen}
        onClose={() => setMiscModalOpen(false)}
        title="Create Standalone Fee Invoice"
        description="Bill workshop, exam retake, placement boot-camp, or certificate fees into Account 4110."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={submitMiscInvoice} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          <div>
            <Label htmlFor="misc-student">Student *</Label>
            <Select
              id="misc-student"
              required
              value={miscStudentId}
              onChange={(e) => setMiscStudentId(e.target.value)}
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.student_code})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="misc-desc">Fee Description *</Label>
              <Input
                id="misc-desc"
                required
                minLength={3}
                placeholder="e.g. AWS Exam Voucher Fee"
                value={miscDescription}
                onChange={(e) => setMiscDescription(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="misc-amount">Amount (₹ INR) *</Label>
              <Input
                id="misc-amount"
                type="number"
                required
                min="1"
                step="0.01"
                value={miscAmount}
                onChange={(e) => setMiscAmount(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="misc-tax-mode">Tax Mode *</Label>
              <Select
                id="misc-tax-mode"
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as GstTaxMode)}
              >
                <option value="inclusive">GST Inclusive</option>
                <option value="exclusive">GST Exclusive</option>
                <option value="exempt">Exempt</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="misc-gst-type">Supply Type *</Label>
              <Select
                id="misc-gst-type"
                value={gstType}
                onChange={(e) => setGstType(e.target.value as GstSupplyType)}
              >
                <option value="intra_state">Intra-State</option>
                <option value="inter_state">Inter-State</option>
                <option value="exempt">Exempt</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="misc-rate">GST Rate (%)</Label>
              <Input
                id="misc-rate"
                type="number"
                min="0"
                max="28"
                value={taxRatePct}
                onChange={(e) => setTaxRatePct(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            Preview: Taxable <CurrencyText value={miscTaxPreview.subtotalInr} /> + Tax{" "}
            <CurrencyText value={miscTaxPreview.taxInr} /> = Total{" "}
            <strong><CurrencyText value={miscTaxPreview.totalInr} /></strong>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setMiscModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Misc Invoice"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Service Invoice Multi-Line Builder Modal */}
      <ModalDialog
        open={serviceModalOpen}
        onClose={() => setServiceModalOpen(false)}
        title="Create Itemized Academy Service Invoice"
        description="Build multi-line invoices for course fees, admission fees, exams, or certifications with automatic GST & GL posting."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={submitServiceInvoice} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="svc-student">Student / Customer *</Label>
              <Select
                id="svc-student"
                required
                value={miscStudentId}
                onChange={(e) => setMiscStudentId(e.target.value)}
              >
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.student_code} — {st.full_name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="svc-type">Service Category *</Label>
              <Select
                id="svc-type"
                value={serviceType}
                onChange={(e) =>
                  setServiceType(
                    e.target.value as "tuition" | "admission" | "certification" | "service" | "misc"
                  )
                }
              >
                <option value="admission">Admission Fee</option>
                <option value="tuition">Course Tuition</option>
                <option value="certification">Exam / Certification</option>
                <option value="service">Workshop / Service</option>
                <option value="misc">Other Misc Fee</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <Label htmlFor="svc-issue">Issue Date *</Label>
              <Input
                id="svc-issue"
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="svc-due">Due Date *</Label>
              <Input
                id="svc-due"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="svc-tax-mode">Tax Mode *</Label>
              <Select
                id="svc-tax-mode"
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as GstTaxMode)}
              >
                <option value="inclusive">GST Inclusive</option>
                <option value="exclusive">GST Exclusive</option>
                <option value="exempt">Exempt</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="svc-gst-type">Supply Type *</Label>
              <Select
                id="svc-gst-type"
                value={gstType}
                onChange={(e) => setGstType(e.target.value as GstSupplyType)}
              >
                <option value="intra_state">Intra-State (CGST+SGST)</option>
                <option value="inter_state">Inter-State (IGST)</option>
                <option value="exempt">Exempt</option>
              </Select>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Billable Line Items ({serviceItems.length})
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setServiceItems((prev) => [
                    ...prev,
                    {
                      description: "",
                      sacCode: DEFAULT_EDU_SAC_CODE,
                      quantity: "1",
                      unitPriceInr: "1000",
                      discountInr: "0",
                      taxRatePct: "18",
                    },
                  ])
                }
              >
                <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Add Line Item
              </Button>
            </div>

            {serviceItems.map((item, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-md border border-slate-100 bg-slate-50 p-2 sm:grid-cols-12"
              >
                <div className="sm:col-span-4">
                  <Input
                    placeholder="Service / Fee Description"
                    required
                    value={item.description}
                    onChange={(e) =>
                      setServiceItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, description: e.target.value } : row
                        )
                      )
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) =>
                      setServiceItems((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, quantity: e.target.value } : row))
                      )
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    min="1"
                    step="0.01"
                    placeholder="Unit INR"
                    value={item.unitPriceInr}
                    onChange={(e) =>
                      setServiceItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, unitPriceInr: e.target.value } : row
                        )
                      )
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Discount"
                    value={item.discountInr}
                    onChange={(e) =>
                      setServiceItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, discountInr: e.target.value } : row
                        )
                      )
                    }
                  />
                </div>
                <div className="flex items-center gap-1 sm:col-span-2">
                  <Input
                    type="number"
                    min="0"
                    max="28"
                    placeholder="GST %"
                    value={item.taxRatePct}
                    onChange={(e) =>
                      setServiceItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, taxRatePct: e.target.value } : row
                        )
                      )
                    }
                  />
                  {serviceItems.length > 1 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setServiceItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="svc-terms">Payment Terms</Label>
              <Input
                id="svc-terms"
                value={servicePaymentTerms}
                onChange={(e) => setServicePaymentTerms(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="svc-notes">Notes (Optional)</Label>
              <Input
                id="svc-notes"
                placeholder="Internal or customer note"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-950">
            Preview Total: Taxable <CurrencyText value={servicePreview.subtotalInr} /> + GST{" "}
            <CurrencyText value={servicePreview.taxInr} /> ={" "}
            <strong className="text-sm"><CurrencyText value={servicePreview.totalInr} /></strong>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setServiceModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Posting..." : "Generate Tax Invoice"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* View Tax Invoice Modal */}
      <ModalDialog
        open={Boolean(viewInvoice)}
        onClose={() => setViewInvoice(null)}
        title={viewInvoice ? `Tax Invoice ${viewInvoice.invoice_number}` : "Invoice"}
        description={viewInvoice ? `${viewInvoice.student_name} (${viewInvoice.student_code}) · ${viewInvoice.branch_name}` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {viewInvoice ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <StatusBadge status={viewInvoice.status} />
              <span>SAC: {viewInvoice.sac_code} · POS: {viewInvoice.place_of_supply_state ?? "—"}</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left">Description</th>
                    <th scope="col" className="px-3 py-2 text-right">Taxable</th>
                    <th scope="col" className="px-3 py-2 text-right">Tax</th>
                    <th scope="col" className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewInvoice.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.description}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs">
                        <CurrencyText value={item.taxable_inr} />
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-xs">
                        <CurrencyText value={item.tax_inr} />
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-xs font-semibold">
                        <CurrencyText value={item.line_total_inr} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-4">
              <div>Subtotal: <strong><CurrencyText value={viewInvoice.subtotal_inr} /></strong></div>
              <div>CGST: <strong><CurrencyText value={viewInvoice.cgst_inr} /></strong></div>
              <div>SGST/IGST: <strong><CurrencyText value={viewInvoice.sgst_inr + viewInvoice.igst_inr} /></strong></div>
              <div>Balance Due: <strong><CurrencyText value={viewInvoice.balance_inr} /></strong></div>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {/* Credit Note Modal */}
      <ModalDialog
        open={Boolean(cnTarget)}
        onClose={() => setCnTarget(null)}
        title={cnTarget ? `Issue Credit Note — ${cnTarget.invoice_number}` : "Issue Credit Note"}
        description="Reduces student receivable balance and posts proportional reversal to Contra-Revenue (4200) and Output GST."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={submitCreditNote} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div>
            <Label htmlFor="cn-amount">Credit Amount (Max ₹{cnTarget?.balance_inr.toFixed(2)}) *</Label>
            <Input
              id="cn-amount"
              type="number"
              required
              min="0.01"
              max={cnTarget?.balance_inr ?? undefined}
              step="0.01"
              value={cnAmount}
              onChange={(e) => setCnAmount(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="cn-reason">Reason *</Label>
            <Textarea
              id="cn-reason"
              required
              minLength={3}
              rows={2}
              placeholder="e.g. Scholarship discount / partial course drop adjustment"
              value={cnReason}
              onChange={(e) => setCnReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setCnTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Issuing..." : "Issue Credit Note"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Void Invoice Modal */}
      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={voidTarget ? `Void Unpaid Invoice ${voidTarget.invoice_number}` : "Void Invoice"}
        description="Reverses the invoice's GL posting and unlocks the enrollment for re-invoicing if applicable."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={submitVoidInvoice} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div>
            <Label htmlFor="void-reason">Void Reason *</Label>
            <Textarea
              id="void-reason"
              required
              minLength={3}
              rows={2}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setVoidTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={saving}>
              {saving ? "Voiding..." : "Void & Reverse GL"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
