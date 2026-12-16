"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Clock, Plus, RotateCcw } from "lucide-react";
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
  recordPaymentAction,
  refundPaymentAction,
} from "@/modules/finance/payments/actions";
import type {
  BankAccountOption,
  OpenInvoiceForPayment,
  PaymentRecord,
  RefundRecord,
} from "@/modules/finance/payments/queries";
import { roundINR } from "@/modules/finance/utils";

interface PaymentsClientProps {
  rows: PaymentRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  refunds: RefundRecord[];
  openInvoices: OpenInvoiceForPayment[];
  students: StudentOption[];
  bankAccounts: BankAccountOption[];
  branches: BranchOption[];
  canCollect: boolean;
  canRefund: boolean;
  initialStudentId?: string;
  initialInvoiceId?: string;
}

export function PaymentsClient({
  rows,
  totalCount,
  page,
  pageSize,
  refunds,
  openInvoices,
  students,
  bankAccounts,
  branches,
  canCollect,
  canRefund,
  initialStudentId,
  initialInvoiceId,
}: PaymentsClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialInvObj = React.useMemo(
    () => openInvoices.find((i) => i.id === initialInvoiceId) ?? null,
    [openInvoices, initialInvoiceId]
  );

  const [search, setSearch] = React.useState(searchParams.get("q") ?? "");
  const [branchFilter, setBranchFilter] = React.useState(searchParams.get("branchId") ?? "");

  const [collectOpen, setCollectOpen] = React.useState(
    Boolean((initialStudentId || initialInvoiceId) && canCollect)
  );
  const [studentId, setStudentId] = React.useState(
    initialStudentId ?? initialInvObj?.student_id ?? students[0]?.id ?? ""
  );
  const [bankAccountId, setBankAccountId] = React.useState(bankAccounts[0]?.id ?? "");
  const [amountInr, setAmountInr] = React.useState(
    initialInvObj ? String(initialInvObj.balance_inr) : ""
  );
  const [method, setMethod] = React.useState<
    "upi" | "bank_transfer" | "card" | "cash" | "cheque" | "online_gateway"
  >("upi");
  const [paymentDate, setPaymentDate] = React.useState(getISTTodayISO());
  const [referenceNo, setReferenceNo] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [allocMap, setAllocMap] = React.useState<Record<string, string>>(() =>
    initialInvObj ? { [initialInvObj.id]: String(initialInvObj.balance_inr) } : {}
  );
  const [idempotencyKey, setIdempotencyKey] = React.useState(() => `rcpt-${Date.now()}`);

  const [refundTarget, setRefundTarget] = React.useState<PaymentRecord | null>(null);
  const [refundBankId, setRefundBankId] = React.useState(bankAccounts[0]?.id ?? "");
  const [refundAmount, setRefundAmount] = React.useState("");
  const [refundMethod, setRefundMethod] = React.useState<
    "upi" | "bank_transfer" | "card" | "cash" | "cheque" | "online_gateway"
  >("bank_transfer");
  const [refundDate, setRefundDate] = React.useState(getISTTodayISO());
  const [refundRef, setRefundRef] = React.useState("");
  const [refundReason, setRefundReason] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const selectedStudent = React.useMemo(
    () => students.find((s) => s.id === studentId) ?? null,
    [students, studentId]
  );

  const studentBankOptions = React.useMemo(() => {
    if (!selectedStudent?.branch_id) return bankAccounts;
    const sameBranch = bankAccounts.filter((b) => b.branch_id === selectedStudent.branch_id);
    return sameBranch.length > 0 ? sameBranch : bankAccounts;
  }, [bankAccounts, selectedStudent]);

  const studentOpenInvoices = React.useMemo(
    () => openInvoices.filter((inv) => inv.student_id === studentId),
    [openInvoices, studentId]
  );

  const allocationSummary = React.useMemo(() => {
    const totalReceipt = roundINR(Number(amountInr || 0));
    let totalAllocated = 0;
    for (const inv of studentOpenInvoices) {
      totalAllocated = roundINR(totalAllocated + Number(allocMap[inv.id] || 0));
    }
    return {
      totalReceipt,
      totalAllocated,
      unallocatedAdvance: roundINR(Math.max(totalReceipt - totalAllocated, 0)),
      exceeds: totalAllocated > totalReceipt + 0.001,
    };
  }, [amountInr, studentOpenInvoices, allocMap]);

  const summary = React.useMemo(() => {
    let collected = 0;
    let unallocated = 0;
    let refunded = 0;
    for (const r of rows) {
      collected += r.amount_inr;
      unallocated += r.unallocated_inr;
      refunded += r.refunded_inr;
    }
    return { collected, unallocated, refunded };
  }, [rows]);

  const pushQuery = (updates: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined || v === "") params.delete(k);
      else params.set(k, String(v));
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  const openCollectModal = () => {
    const defaultStudent = students[0]?.id ?? "";
    const matchingBank =
      bankAccounts.find((b) => b.branch_id === students[0]?.branch_id) ?? bankAccounts[0];
    setStudentId(defaultStudent);
    setBankAccountId(matchingBank?.id ?? "");
    setAmountInr("");
    setMethod("upi");
    setPaymentDate(getISTTodayISO());
    setReferenceNo("");
    setNotes("");
    setAllocMap({});
    setIdempotencyKey(`rcpt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setFormError(null);
    setCollectOpen(true);
  };

  const handleAutoAllocateFifo = () => {
    let remaining = roundINR(Number(amountInr || 0));
    const nextMap: Record<string, string> = {};
    for (const inv of studentOpenInvoices) {
      if (remaining <= 0) break;
      const take = roundINR(Math.min(remaining, inv.balance_inr));
      if (take > 0) {
        nextMap[inv.id] = String(take);
        remaining = roundINR(remaining - take);
      }
    }
    setAllocMap(nextMap);
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const allocations = studentOpenInvoices
      .map((inv) => ({
        invoice_id: inv.id,
        allocated_inr: roundINR(Number(allocMap[inv.id] || 0)),
      }))
      .filter((a) => a.allocated_inr > 0);

    setSaving(true);
    const res = await recordPaymentAction({
      studentId,
      bankAccountId,
      amountInr: Number(amountInr || 0),
      method,
      paymentDate,
      referenceNo,
      allocations,
      notes,
      idempotencyKey,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setCollectOpen(false);
    setFeedback({
      type: "ok",
      message: `Recorded receipt ${res.data.receiptNumber}. Invoice balances, bank balance, and General Ledger updated atomically.`,
    });
    router.refresh();
  };

  const submitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setFormError(null);
    setSaving(true);
    const res = await refundPaymentAction({
      paymentId: refundTarget.id,
      bankAccountId: refundBankId,
      amountInr: Number(refundAmount || 0),
      method: refundMethod,
      reason: refundReason,
      refundDate,
      referenceNo: refundRef,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setRefundTarget(null);
    setFeedback({
      type: "ok",
      message: `Issued refund ${res.data.refundNumber}. Restored AR/Advance balances and posted GL entry.`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<PaymentRecord>[] = [
    {
      key: "receipt",
      header: "Receipt #",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">
            {row.receipt_number}
          </span>
          <div className="text-xs text-slate-500">
            <DateTimeText value={row.payment_date} mode="date" /> · {row.branch_code}
          </div>
        </div>
      ),
    },
    {
      key: "student",
      header: "Student & Deposit Account",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.student_name}</div>
          <div className="text-xs text-slate-500">
            {row.student_code} · {row.bank_account_name}
          </div>
        </div>
      ),
    },
    {
      key: "method",
      header: "Mode / Ref",
      cell: (row) => (
        <div className="text-xs">
          <Badge variant="default" className="uppercase">
            {row.method.replaceAll("_", " ")}
          </Badge>
          {row.reference_no ? <div className="mt-0.5 text-slate-500">{row.reference_no}</div> : null}
        </div>
      ),
    },
    {
      key: "allocations",
      header: "Invoice Allocations",
      cell: (row) =>
        row.allocations.length > 0 ? (
          <div className="space-y-0.5 text-xs">
            {row.allocations.map((a) => (
              <div key={a.id} className="font-mono text-slate-700">
                {a.invoice_number}: <CurrencyText value={a.allocated_inr} />
              </div>
            ))}
          </div>
        ) : row.unallocated_inr > 0 ? (
          <span className="text-xs text-blue-700">Student Fee Advance</span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: "amount",
      header: "Received",
      align: "right",
      cell: (row) => (
        <div>
          <CurrencyText
            value={row.amount_inr}
            className="font-mono text-sm font-semibold text-emerald-700"
          />
          {row.refunded_inr > 0 ? (
            <div className="text-[11px] text-rose-600">
              Refunded: <CurrencyText value={row.refunded_inr} />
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
      cell: (row) => {
        const refundable = roundINR(row.amount_inr - row.refunded_inr);
        return canRefund && refundable > 0 && row.status !== "reversed" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setRefundTarget(row);
              setRefundBankId(row.bank_account_id ?? bankAccounts[0]?.id ?? "");
              setRefundAmount(String(refundable));
              setRefundMethod("bank_transfer");
              setRefundDate(getISTTodayISO());
              setRefundRef("");
              setRefundReason("");
              setFormError(null);
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Refund
          </Button>
        ) : null;
      },
    },
  ];

  const refundColumns: DataTableColumn<RefundRecord>[] = [
    {
      key: "rfd",
      header: "Refund #",
      cell: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">{r.refund_number}</span>
          <div className="text-xs text-slate-500">
            <DateTimeText value={r.refund_date} mode="date" /> · {r.receipt_number}
          </div>
        </div>
      ),
    },
    {
      key: "student",
      header: "Student & Account",
      cell: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.student_name}</div>
          <div className="text-xs text-slate-500">{r.bank_account_name}</div>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      cell: (r) => <span className="text-sm text-slate-700">{r.reason}</span>,
    },
    {
      key: "amt",
      header: "Refunded",
      align: "right",
      cell: (r) => (
        <CurrencyText value={r.amount_inr} className="font-mono text-sm font-semibold text-rose-700" />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Collection & Refunds"
        description="Idempotent student fee receipts with partial or multi-invoice allocations, advance tracking, and atomic refunds."
        actions={
          <>
            <Link
              href="/finance/receivables"
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              AR Aging Report
            </Link>
            {canCollect ? (
              <Button type="button" onClick={openCollectModal}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Collect Fee Payment
              </Button>
            ) : null}
          </>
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
              Page Receipts Collected
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">
              <CurrencyText value={summary.collected} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Unallocated Advances (2020)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-blue-700">
              <CurrencyText value={summary.unallocated} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Refunded Amount
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-rose-700">
              <CurrencyText value={summary.refunded} />
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="min-w-44">
          <Label htmlFor="pay-branch-filter">Branch</Label>
          <Select
            id="pay-branch-filter"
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
        caption="Student Fee Receipts"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search receipt #, UTR reference, or notes..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No fee payments recorded yet."
      />

      {refunds.length > 0 ? (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Student Fee Refunds</h2>
          <DataTable
            caption="Student Refunds Register"
            columns={refundColumns}
            rows={refunds}
            rowKey={(r) => r.id}
            emptyMessage="No refunds issued."
          />
        </div>
      ) : null}

      {/* Collect Payment Modal */}
      <ModalDialog
        open={collectOpen}
        onClose={() => setCollectOpen(false)}
        title="Collect Student Fee Payment"
        description="Allocates payment against one or more student invoices (partial or full), deposits to Bank/Cash, and posts double-entry GL."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={submitPayment} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="pay-student">Student *</Label>
              <Select
                id="pay-student"
                required
                value={studentId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setStudentId(nextId);
                  setAllocMap({});
                  const st = students.find((s) => s.id === nextId);
                  const brBank = bankAccounts.find((b) => b.branch_id === st?.branch_id);
                  if (brBank) setBankAccountId(brBank.id);
                }}
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.student_code})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="pay-bank">Deposit Into Bank / Cash Account *</Label>
              <Select
                id="pay-bank"
                required
                value={bankAccountId}
                onChange={(e) => setBankAccountId(e.target.value)}
              >
                {studentBankOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    [{b.branch_code}] {b.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <Label htmlFor="pay-amt">Amount Received (₹) *</Label>
              <Input
                id="pay-amt"
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pay-method">Payment Mode *</Label>
              <Select
                id="pay-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
              >
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
                <option value="card">Card POS</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
                <option value="online_gateway">Payment Gateway</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="pay-date">Receipt Date (IST) *</Label>
              <Input
                id="pay-date"
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pay-ref">UTR / Reference No</Label>
              <Input
                id="pay-ref"
                placeholder="UPI / UTR / Cheque #"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Allocate to Open Invoices ({studentOpenInvoices.length})
              </span>
              {studentOpenInvoices.length > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={handleAutoAllocateFifo}>
                  Auto-Fill Oldest First
                </Button>
              ) : null}
            </div>

            {studentOpenInvoices.length === 0 ? (
              <p className="text-xs text-slate-600">
                No unpaid invoices for this student. Full amount will be credited to Account 2020 (Student Fee Advances).
              </p>
            ) : (
              <div className="space-y-2">
                {studentOpenInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="grid items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-5">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {inv.invoice_number}
                      </div>
                      <div className="text-xs text-slate-500">
                        Due <DateTimeText value={inv.due_date} mode="date" /> · Balance{" "}
                        <strong><CurrencyText value={inv.balance_inr} /></strong>
                      </div>
                    </div>
                    <div className="sm:col-span-4">
                      <Label htmlFor={`alloc-${inv.id}`}>Allocate (₹)</Label>
                      <Input
                        id={`alloc-${inv.id}`}
                        type="number"
                        min="0"
                        max={inv.balance_inr}
                        step="0.01"
                        placeholder="0.00"
                        value={allocMap[inv.id] ?? ""}
                        onChange={(e) =>
                          setAllocMap((prev) => ({ ...prev, [inv.id]: e.target.value }))
                        }
                      />
                    </div>
                    <div className="flex justify-end sm:col-span-3">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAllocMap((prev) => ({ ...prev, [inv.id]: String(inv.balance_inr) }));
                          if (!amountInr) setAmountInr(String(inv.balance_inr));
                        }}
                      >
                        Full Balance
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div>
                Allocated: <strong><CurrencyText value={allocationSummary.totalAllocated} /></strong>{" "}
                · Unallocated Advance:{" "}
                <strong><CurrencyText value={allocationSummary.unallocatedAdvance} /></strong>
              </div>
              {allocationSummary.exceeds ? (
                <span className="font-semibold text-rose-700">
                  Allocation exceeds payment amount
                </span>
              ) : null}
            </div>
          </div>

          <div>
            <Label htmlFor="pay-notes">Receipt Notes</Label>
            <Textarea
              id="pay-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setCollectOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || allocationSummary.exceeds}>
              {saving ? "Recording..." : "Record Fee Receipt"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Refund Modal */}
      <ModalDialog
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={refundTarget ? `Refund Payment ${refundTarget.receipt_number}` : "Issue Refund"}
        description="Credits payout Bank/Cash account, restores AR or reduces Student Advance, and logs refund voucher."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={submitRefund} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="rfd-amt">Refund Amount (₹) *</Label>
              <Input
                id="rfd-amt"
                type="number"
                required
                min="0.01"
                step="0.01"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="rfd-date">Refund Date (IST) *</Label>
              <Input
                id="rfd-date"
                type="date"
                required
                value={refundDate}
                onChange={(e) => setRefundDate(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="rfd-bank">Paid From Account *</Label>
              <Select
                id="rfd-bank"
                required
                value={refundBankId}
                onChange={(e) => setRefundBankId(e.target.value)}
              >
                {bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>
                    [{b.branch_code}] {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="rfd-method">Refund Mode *</Label>
              <Select
                id="rfd-method"
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as typeof refundMethod)}
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="rfd-ref">Reference / UTR</Label>
            <Input
              id="rfd-ref"
              value={refundRef}
              onChange={(e) => setRefundRef(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="rfd-reason">Refund Reason *</Label>
            <Textarea
              id="rfd-reason"
              required
              minLength={3}
              rows={2}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={saving}>
              {saving ? "Refunding..." : "Process Refund"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
