"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Banknote, Check, Plus, X } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import {
  payReimbursementDirectAction,
  reviewReimbursementStatusAction,
  submitReimbursementAction,
} from "@/modules/hr/operations/actions";
import type { ReimbursementRow } from "@/modules/hr/operations/queries";
import type { BankAccountOption } from "@/modules/hr/payroll/queries";
import type { EmployeeOption } from "@/modules/hr/employees/queries";

interface ReimbursementsClientProps {
  employees: EmployeeOption[];
  myEmployee: { id: string; employee_code: string; full_name: string } | null;
  claims: ReimbursementRow[];
  bankAccounts: BankAccountOption[];
  canApprove: boolean;
  canSubmit: boolean;
}

export function ReimbursementsClient({
  employees,
  myEmployee,
  claims,
  bankAccounts,
  canApprove,
  canSubmit,
}: ReimbursementsClientProps) {
  const router = useRouter();
  const todayIst = getISTTodayISO();
  const [submitOpen, setSubmitOpen] = React.useState(false);
  const [payTarget, setPayTarget] = React.useState<ReimbursementRow | null>(null);
  const [payBankId, setPayBankId] = React.useState(bankAccounts[0]?.id ?? "");
  const [payDate, setPayDate] = React.useState(todayIst);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const selectableEmployees = React.useMemo(() => {
    if (canApprove && employees.length > 0) return employees;
    if (myEmployee) {
      return [
        {
          id: myEmployee.id,
          employee_code: myEmployee.employee_code,
          full_name: myEmployee.full_name,
          branch_id: null,
          department_id: null,
          shift_id: null,
          base_salary_inr: 0,
          status: "active",
          profile_id: null,
        },
      ];
    }
    return [];
  }, [canApprove, employees, myEmployee]);

  const [form, setForm] = React.useState({
    employeeId: selectableEmployees[0]?.id ?? "",
    claimDate: todayIst,
    category: "travel" as "travel" | "internet" | "training" | "medical" | "meals" | "office" | "other",
    title: "",
    description: "",
    amountInr: "1500",
  });

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await submitReimbursementAction({
      ...form,
      amountInr: Number(form.amountInr || 0),
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setSubmitOpen(false);
    setForm((p) => ({ ...p, title: "", description: "" }));
    setFeedback({ type: "ok", text: `Reimbursement claim ${res.data.claimNumber} submitted.` });
    router.refresh();
  };

  const handleReview = async (reimbursementId: string, decision: "approved" | "rejected") => {
    setSaving(true);
    setFeedback(null);
    const res = await reviewReimbursementStatusAction({ reimbursementId, decision });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: "ok",
      text:
        decision === "approved"
          ? "Claim approved (eligible for payroll inclusion or direct bank settlement)."
          : "Claim rejected.",
    });
    router.refresh();
  };

  const handleDirectPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || !payBankId) return;
    setSaving(true);
    setFeedback(null);
    const res = await payReimbursementDirectAction({
      reimbursementId: payTarget.id,
      bankAccountId: payBankId,
      payDate,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setPayTarget(null);
    setFeedback({
      type: "ok",
      text: "Reimbursement paid directly from bank & posted to Finance GL (DR 5210 / CR Bank).",
    });
    router.refresh();
  };

  const columns: DataTableColumn<ReimbursementRow>[] = [
    {
      key: "num",
      header: "Claim #",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.claim_number}</p>
          <p className="text-xs text-slate-500">
            <DateTimeText value={row.claim_date} mode="date" />
          </p>
        </div>
      ),
    },
    {
      key: "emp",
      header: "Employee",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.employee_name}</p>
          <p className="font-mono text-xs text-slate-500">{row.employee_code}</p>
        </div>
      ),
    },
    {
      key: "title",
      header: "Expense Claim",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-800">{row.title}</p>
          <p className="text-xs capitalize text-slate-500">{row.category}</p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      cell: (row) => <CurrencyText value={row.amount_inr} />,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "act",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {canApprove && row.status === "pending" && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => handleReview(row.id, "approved")}
              >
                <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Approve
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => handleReview(row.id, "rejected")}
              >
                <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Reject
              </Button>
            </>
          )}
          {canApprove && (row.status === "pending" || row.status === "approved") && (
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => {
                const branchBank =
                  bankAccounts.find((b) => b.branch_id === row.branch_id) ?? bankAccounts[0];
                setPayBankId(branchBank?.id ?? "");
                setPayTarget(row);
              }}
            >
              <Banknote className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Pay Direct
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Reimbursements"
        description="Submit staff expense claims, approve for monthly payroll settlement, or pay directly via Finance GL (5210)."
        actions={
          canSubmit && selectableEmployees.length > 0 ? (
            <Button type="button" onClick={() => setSubmitOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Submit Claim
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
        caption="Staff expense reimbursement claims"
        columns={columns}
        rows={claims}
        rowKey={(r) => r.id}
        emptyMessage="No reimbursement claims recorded yet."
      />

      <ModalDialog
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        title="Submit Expense Reimbursement Claim"
        description="Approved claims settle automatically in monthly payroll or via direct payout."
      >
        <form onSubmit={handleSubmitClaim} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="rmb-emp" className="text-sm font-medium text-slate-700">
              Employee
            </label>
            <select
              id="rmb-emp"
              required
              value={form.employeeId}
              onChange={(e) => setForm((p) => ({ ...p, employeeId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {selectableEmployees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.employee_code})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="rmb-date" className="text-xs font-medium text-slate-700">
                Date (IST)
              </label>
              <Input
                id="rmb-date"
                type="date"
                required
                value={form.claimDate}
                onChange={(e) => setForm((p) => ({ ...p, claimDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rmb-cat" className="text-xs font-medium text-slate-700">
                Category
              </label>
              <select
                id="rmb-cat"
                value={form.category}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    category: e.target.value as
                      | "travel"
                      | "internet"
                      | "training"
                      | "medical"
                      | "meals"
                      | "office"
                      | "other",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
              >
                <option value="travel">Travel</option>
                <option value="internet">Internet</option>
                <option value="training">Training</option>
                <option value="medical">Medical</option>
                <option value="meals">Meals</option>
                <option value="office">Office</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rmb-amt" className="text-xs font-medium text-slate-700">
                Amount (INR)
              </label>
              <Input
                id="rmb-amt"
                type="number"
                min={1}
                step="0.01"
                required
                value={form.amountInr}
                onChange={(e) => setForm((p) => ({ ...p, amountInr: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rmb-title" className="text-sm font-medium text-slate-700">
              Expense Title
            </label>
            <Input
              id="rmb-title"
              required
              placeholder="e.g. Campus visit travel fare"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="rmb-desc" className="text-sm font-medium text-slate-700">
              Notes
            </label>
            <Input
              id="rmb-desc"
              placeholder="Receipt number or brief details"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSubmitOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Submitting..." : "Submit Claim"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Settle Reimbursement via Finance GL"
        description={
          payTarget
            ? `Posts DR 5210 Employee Expense Reimbursements / CR Bank for ${payTarget.claim_number} (₹${payTarget.amount_inr.toLocaleString("en-IN")}).`
            : undefined
        }
      >
        <form onSubmit={handleDirectPay} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="pay-rmb-bank" className="text-sm font-medium text-slate-700">
              Bank / Cash Account
            </label>
            <select
              id="pay-rmb-bank"
              required
              value={payBankId}
              onChange={(e) => setPayBankId(e.target.value)}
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
          <div className="space-y-1.5">
            <label htmlFor="pay-rmb-date" className="text-sm font-medium text-slate-700">
              Payment Date (IST)
            </label>
            <Input
              id="pay-rmb-date"
              type="date"
              required
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Settling..." : "Approve & Pay Direct"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
