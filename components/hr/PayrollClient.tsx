"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Banknote, CheckCircle2, Edit3, Plus, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import { getISTTodayISO } from "@/lib/utils/date";
import {
  adjustDraftPayrollRunAction,
  approvePayrollBatchAction,
  generatePayrollBatchAction,
  payPayrollBatchAction,
  reversePayrollBatchAction,
} from "@/modules/hr/payroll/actions";
import type {
  BankAccountOption,
  PayrollBatchRow,
  PayrollRunRow,
} from "@/modules/hr/payroll/queries";
import type { BranchOption } from "@/modules/academics/branches/queries";

interface PayrollClientProps {
  branches: BranchOption[];
  batches: PayrollBatchRow[];
  runs: PayrollRunRow[];
  bankAccounts: BankAccountOption[];
  canManagePayroll: boolean;
  canApprovePayroll: boolean;
  canReversePayroll: boolean;
  canExport: boolean;
}

export function PayrollClient({
  branches,
  batches,
  runs,
  bankAccounts,
  canManagePayroll,
  canApprovePayroll,
  canReversePayroll,
  canExport,
}: PayrollClientProps) {
  const router = useRouter();
  const todayIst = getISTTodayISO();
  const [genOpen, setGenOpen] = React.useState(false);
  const [approveTarget, setApproveTarget] = React.useState<PayrollBatchRow | null>(null);
  const [payTarget, setPayTarget] = React.useState<PayrollBatchRow | null>(null);
  const [reverseTarget, setReverseTarget] = React.useState<PayrollBatchRow | null>(null);
  const [adjustTarget, setAdjustTarget] = React.useState<PayrollRunRow | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [genForm, setGenForm] = React.useState({
    branchId: branches[0]?.id ?? "",
    monthYear: todayIst.slice(0, 7),
    notes: "",
  });

  const [accrualDate, setAccrualDate] = React.useState(todayIst);
  const [payForm, setPayForm] = React.useState({
    bankAccountId: bankAccounts[0]?.id ?? "",
    paidOn: todayIst,
    paymentReference: "",
  });
  const [revForm, setRevForm] = React.useState({
    reversalDate: todayIst,
    reason: "",
  });
  const [adjForm, setAdjForm] = React.useState({
    incentivesInr: "0",
    overtimePayInr: "0",
    tdsDeductionInr: "0",
    otherDeductionsInr: "0",
  });

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await generatePayrollBatchAction(genForm);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setGenOpen(false);
    setFeedback({ type: "ok", text: `Generated draft payroll batch ${res.data.batchNumber}.` });
    router.refresh();
  };

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    setSaving(true);
    setFeedback(null);
    const res = await approvePayrollBatchAction({
      batchId: approveTarget.id,
      accrualDate,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setApproveTarget(null);
    setFeedback({
      type: "ok",
      text: "Payroll batch approved & posted to Finance General Ledger (DR 5200/5210/5220 · CR 2200/2210/2220/1410).",
    });
    router.refresh();
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setSaving(true);
    setFeedback(null);
    const res = await payPayrollBatchAction({
      batchId: payTarget.id,
      bankAccountId: payForm.bankAccountId,
      paidOn: payForm.paidOn,
      paymentReference: payForm.paymentReference,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setPayTarget(null);
    setFeedback({
      type: "ok",
      text: "Payroll disbursed from bank account with GL payout & bank reconciliation entry.",
    });
    router.refresh();
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setSaving(true);
    setFeedback(null);
    const res = await reversePayrollBatchAction({
      batchId: reverseTarget.id,
      reversalDate: revForm.reversalDate,
      reason: revForm.reason,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setReverseTarget(null);
    setRevForm((p) => ({ ...p, reason: "" }));
    setFeedback({
      type: "ok",
      text: "Payroll batch reversed cleanly via mirror Finance GL reversal entry.",
    });
    router.refresh();
  };

  const handleAdjustSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setSaving(true);
    setFeedback(null);
    const res = await adjustDraftPayrollRunAction({
      runId: adjustTarget.id,
      incentivesInr: Number(adjForm.incentivesInr || 0),
      overtimePayInr: Number(adjForm.overtimePayInr || 0),
      tdsDeductionInr: Number(adjForm.tdsDeductionInr || 0),
      otherDeductionsInr: Number(adjForm.otherDeductionsInr || 0),
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setAdjustTarget(null);
    setFeedback({ type: "ok", text: "Draft payslip adjustments saved." });
    router.refresh();
  };

  const batchColumns: DataTableColumn<PayrollBatchRow>[] = [
    {
      key: "batch",
      header: "Batch #",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.batch_number}</p>
          <p className="text-xs text-slate-500">
            {row.month_year} · {row.branch_name ?? "Branch"}
          </p>
        </div>
      ),
    },
    {
      key: "count",
      header: "Staff",
      align: "right",
      cell: (row) => String(row.employee_count),
    },
    {
      key: "gross",
      header: "Total Gross",
      align: "right",
      cell: (row) => <CurrencyText value={row.total_gross_inr} />,
    },
    {
      key: "ded",
      header: "Deductions",
      align: "right",
      cell: (row) => <CurrencyText value={row.total_deductions_inr} />,
    },
    {
      key: "net",
      header: "Net Payable",
      align: "right",
      cell: (row) => (
        <span className="font-semibold text-slate-900">
          <CurrencyText value={row.total_net_pay_inr} />
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Controls",
      align: "right",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {row.status === "draft" && canApprovePayroll && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setAccrualDate(todayIst);
                setApproveTarget(row);
              }}
            >
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Approve & Post GL
            </Button>
          )}
          {row.status === "approved" && canApprovePayroll && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                const branchBank =
                  bankAccounts.find((b) => b.branch_id === row.branch_id) ?? bankAccounts[0];
                setPayForm({
                  bankAccountId: branchBank?.id ?? "",
                  paidOn: todayIst,
                  paymentReference: "",
                });
                setPayTarget(row);
              }}
            >
              <Banknote className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Pay via Bank
            </Button>
          )}
          {row.status === "approved" && canReversePayroll && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setRevForm({ reversalDate: todayIst, reason: "" });
                setReverseTarget(row);
              }}
            >
              <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Reverse
            </Button>
          )}
        </div>
      ),
    },
  ];

  const runColumns: DataTableColumn<PayrollRunRow>[] = [
    {
      key: "slip",
      header: "Employee / Payslip",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.employee_name}</p>
          <p className="font-mono text-xs text-slate-500">
            {row.payslip_number ?? row.employee_code} · {row.month_year}
          </p>
        </div>
      ),
    },
    {
      key: "days",
      header: "Paid / LOP",
      align: "right",
      cell: (row) => `${row.paid_days} / ${row.lop_days}d`,
    },
    {
      key: "gross",
      header: "Gross Earned",
      align: "right",
      cell: (row) => <CurrencyText value={row.basic_inr + row.allowances_inr} />,
    },
    {
      key: "ded",
      header: "Deductions",
      align: "right",
      cell: (row) => <CurrencyText value={row.deductions_inr} />,
    },
    {
      key: "net",
      header: "Net Pay",
      align: "right",
      cell: (row) => (
        <span className="font-semibold text-emerald-700">
          <CurrencyText value={row.net_pay_inr} />
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "edit",
      header: "Adjust",
      align: "right",
      cell: (row) =>
        row.status === "draft" && canManagePayroll ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setAdjForm({
                incentivesInr: String(row.incentives_inr),
                overtimePayInr: String(row.overtime_pay_inr),
                tdsDeductionInr: String(row.tds_deduction_inr),
                otherDeductionsInr: String(row.other_deductions_inr),
              });
              setAdjustTarget(row);
            }}
          >
            <Edit3 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            Adjust
          </Button>
        ) : (
          <span className="text-xs text-slate-400">Sealed</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly Payroll Runs & Finance GL"
        description="Generate prorated payroll with LOP, overtime, advances, and approved reimbursements; post accruals, disburse bank payouts, and manage reversals."
        actions={
          canManagePayroll ? (
            <Button type="button" onClick={() => setGenOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Generate Monthly Payroll
            </Button>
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

      <DataTable
        caption="Monthly payroll batches"
        columns={batchColumns}
        rows={batches}
        rowKey={(r) => r.id}
        onExportCsv={canExport ? () => triggerDownload("/api/exports/payroll?format=csv") : undefined}
        onExportXlsx={canExport ? () => triggerDownload("/api/exports/payroll?format=xlsx") : undefined}
        emptyMessage="No payroll batches generated yet."
      />

      <DataTable
        caption="Employee payroll register"
        columns={runColumns}
        rows={runs}
        rowKey={(r) => r.id}
        emptyMessage="Generate a monthly payroll batch to compute employee payslips."
      />

      <ModalDialog
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="Generate Monthly Payroll Batch"
        description="Computes LOP deductions from attendance & unpaid leaves, hourly overtime, salary advance EMIs, and unpaid reimbursements."
      >
        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="gen-branch" className="text-sm font-medium text-slate-700">
              Branch
            </label>
            <select
              id="gen-branch"
              required
              value={genForm.branchId}
              onChange={(e) => setGenForm((p) => ({ ...p, branchId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="gen-month" className="text-sm font-medium text-slate-700">
              Payroll Month (YYYY-MM)
            </label>
            <Input
              id="gen-month"
              type="month"
              required
              value={genForm.monthYear}
              onChange={(e) => setGenForm((p) => ({ ...p, monthYear: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="gen-notes" className="text-sm font-medium text-slate-700">
              Batch Notes
            </label>
            <Input
              id="gen-notes"
              placeholder="Optional payroll run remarks"
              value={genForm.notes}
              onChange={(e) => setGenForm((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setGenOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Calculating..." : "Generate Draft Batch"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title="Approve Payroll & Post GL Accrual"
        description={
          approveTarget
            ? `Seals ${approveTarget.batch_number} as immutable and posts double-entry salary accrual (DR 5200/5210/5220 · CR 2200/2210/2220/1410).`
            : undefined
        }
      >
        <form onSubmit={handleApprove} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="app-date" className="text-sm font-medium text-slate-700">
              Accrual Posting Date (IST)
            </label>
            <Input
              id="app-date"
              type="date"
              required
              value={accrualDate}
              onChange={(e) => setAccrualDate(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setApproveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Posting GL..." : "Confirm Approval & Post"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Disburse Approved Payroll via Bank"
        description={
          payTarget
            ? `Posts DR 2200 Accrued Salaries / CR Bank for ₹${payTarget.total_net_pay_inr.toLocaleString("en-IN")} (${payTarget.batch_number}).`
            : undefined
        }
      >
        <form onSubmit={handlePay} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="pay-bank" className="text-sm font-medium text-slate-700">
              Bank / Cash Account
            </label>
            <select
              id="pay-bank"
              required
              value={payForm.bankAccountId}
              onChange={(e) => setPayForm((p) => ({ ...p, bankAccountId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bank_name ? `${b.bank_name} — ${b.name}` : b.name} (Bal: ₹
                  {b.current_balance_inr.toLocaleString("en-IN")})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="pay-date" className="text-sm font-medium text-slate-700">
                Payment Date (IST)
              </label>
              <Input
                id="pay-date"
                type="date"
                required
                value={payForm.paidOn}
                onChange={(e) => setPayForm((p) => ({ ...p, paidOn: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pay-ref" className="text-sm font-medium text-slate-700">
                NEFT / UTR Reference
              </label>
              <Input
                id="pay-ref"
                placeholder="e.g. UTR-2026-12"
                value={payForm.paymentReference}
                onChange={(e) => setPayForm((p) => ({ ...p, paymentReference: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Disbursing..." : "Disburse Salaries"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title="Reverse Approved Payroll Batch"
        description={
          reverseTarget
            ? `Creates a mirror GL reversal entry for ${reverseTarget.batch_number}, restores advance balances, and releases reimbursements.`
            : undefined
        }
      >
        <form onSubmit={handleReverse} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="rev-date" className="text-sm font-medium text-slate-700">
              Reversal Date (IST)
            </label>
            <Input
              id="rev-date"
              type="date"
              required
              value={revForm.reversalDate}
              onChange={(e) => setRevForm((p) => ({ ...p, reversalDate: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rev-reason" className="text-sm font-medium text-slate-700">
              Reversal Reason
            </label>
            <Input
              id="rev-reason"
              required
              minLength={3}
              placeholder="Explain why this accrual batch is being reversed"
              value={revForm.reason}
              onChange={(e) => setRevForm((p) => ({ ...p, reason: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReverseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Reversing..." : "Confirm GL Reversal"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={adjustTarget ? `Adjust Draft Payslip — ${adjustTarget.employee_name}` : "Adjust Payslip"}
        description="Edit variable incentives, overtime pay, TDS, or other deductions before Finance approval."
      >
        <form onSubmit={handleAdjustSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="adj-inc" className="text-xs font-medium text-slate-700">
                Incentives / Bonus (INR)
              </label>
              <Input
                id="adj-inc"
                type="number"
                min={0}
                step="0.01"
                value={adjForm.incentivesInr}
                onChange={(e) => setAdjForm((p) => ({ ...p, incentivesInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="adj-ot" className="text-xs font-medium text-slate-700">
                Overtime Pay (INR)
              </label>
              <Input
                id="adj-ot"
                type="number"
                min={0}
                step="0.01"
                value={adjForm.overtimePayInr}
                onChange={(e) => setAdjForm((p) => ({ ...p, overtimePayInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="adj-tds" className="text-xs font-medium text-slate-700">
                TDS Deduction (INR)
              </label>
              <Input
                id="adj-tds"
                type="number"
                min={0}
                step="0.01"
                value={adjForm.tdsDeductionInr}
                onChange={(e) => setAdjForm((p) => ({ ...p, tdsDeductionInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="adj-oth" className="text-xs font-medium text-slate-700">
                Other Deductions (INR)
              </label>
              <Input
                id="adj-oth"
                type="number"
                min={0}
                step="0.01"
                value={adjForm.otherDeductionsInr}
                onChange={(e) => setAdjForm((p) => ({ ...p, otherDeductionsInr: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdjustTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Update Draft Payslip"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
