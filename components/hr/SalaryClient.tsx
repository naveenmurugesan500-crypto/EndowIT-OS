"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Banknote, Plus } from "lucide-react";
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
  disburseSalaryAdvanceAction,
  requestSalaryAdvanceAction,
  saveSalaryStructureAction,
} from "@/modules/hr/payroll/actions";
import type {
  BankAccountOption,
  SalaryAdvanceRow,
  SalaryStructureRow,
} from "@/modules/hr/payroll/queries";
import type { EmployeeOption } from "@/modules/hr/employees/queries";

interface SalaryClientProps {
  employees: EmployeeOption[];
  structures: SalaryStructureRow[];
  advances: SalaryAdvanceRow[];
  bankAccounts: BankAccountOption[];
  canManageSalary: boolean;
  canApproveDisbursement: boolean;
}

export function SalaryClient({
  employees,
  structures,
  advances,
  bankAccounts,
  canManageSalary,
  canApproveDisbursement,
}: SalaryClientProps) {
  const router = useRouter();
  const [structOpen, setStructOpen] = React.useState(false);
  const [advOpen, setAdvOpen] = React.useState(false);
  const [disburseTarget, setDisburseTarget] = React.useState<SalaryAdvanceRow | null>(null);
  const [selectedBankId, setSelectedBankId] = React.useState(bankAccounts[0]?.id ?? "");
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [structForm, setStructForm] = React.useState({
    employeeId: employees[0]?.id ?? "",
    effectiveFrom: getISTTodayISO(),
    basicInr: "30000",
    hraInr: "12000",
    conveyanceInr: "3000",
    specialAllowanceInr: "5000",
    pfEmployeeInr: "1800",
    ptInr: "200",
    tdsInr: "0",
    otherDeductionsInr: "0",
    notes: "",
  });

  const [advForm, setAdvForm] = React.useState({
    employeeId: employees[0]?.id ?? "",
    requestDate: getISTTodayISO(),
    amountInr: "10000",
    monthlyInstallmentInr: "5000",
    reason: "",
  });

  const handleSaveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveSalaryStructureAction({
      employeeId: structForm.employeeId,
      effectiveFrom: structForm.effectiveFrom,
      basicInr: Number(structForm.basicInr || 0),
      hraInr: Number(structForm.hraInr || 0),
      conveyanceInr: Number(structForm.conveyanceInr || 0),
      specialAllowanceInr: Number(structForm.specialAllowanceInr || 0),
      pfEmployeeInr: Number(structForm.pfEmployeeInr || 0),
      ptInr: Number(structForm.ptInr || 0),
      tdsInr: Number(structForm.tdsInr || 0),
      otherDeductionsInr: Number(structForm.otherDeductionsInr || 0),
      notes: structForm.notes,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setStructOpen(false);
    setFeedback({ type: "ok", text: "Salary structure saved and activated." });
    router.refresh();
  };

  const handleCreateAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await requestSalaryAdvanceAction({
      employeeId: advForm.employeeId,
      requestDate: advForm.requestDate,
      amountInr: Number(advForm.amountInr || 0),
      monthlyInstallmentInr: Number(advForm.monthlyInstallmentInr || 0),
      reason: advForm.reason,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setAdvOpen(false);
    setAdvForm((p) => ({ ...p, reason: "" }));
    setFeedback({ type: "ok", text: `Salary advance ${res.data.advanceNumber} recorded.` });
    router.refresh();
  };

  const handleDisburseAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disburseTarget || !selectedBankId) return;
    setSaving(true);
    setFeedback(null);
    const res = await disburseSalaryAdvanceAction({
      advanceId: disburseTarget.id,
      bankAccountId: selectedBankId,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setDisburseTarget(null);
    setFeedback({ type: "ok", text: "Salary advance disbursed and posted to Finance GL (DR 1410)." });
    router.refresh();
  };

  const structCols: DataTableColumn<SalaryStructureRow>[] = [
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
      key: "basic",
      header: "Basic",
      align: "right",
      cell: (row) => <CurrencyText value={row.basic_inr} />,
    },
    {
      key: "allowances",
      header: "HRA & Allowances",
      align: "right",
      cell: (row) => (
        <CurrencyText value={row.hra_inr + row.conveyance_inr + row.special_allowance_inr} />
      ),
    },
    {
      key: "gross",
      header: "Gross CTC",
      align: "right",
      cell: (row) => <CurrencyText value={row.gross_salary_inr} />,
    },
    {
      key: "ded",
      header: "PF / PT / TDS",
      align: "right",
      cell: (row) => <CurrencyText value={row.total_deductions_inr} />,
    },
    {
      key: "net",
      header: "Monthly Net",
      align: "right",
      cell: (row) => (
        <span className="font-semibold text-emerald-700">
          <CurrencyText value={row.net_salary_inr} />
        </span>
      ),
    },
  ];

  const advCols: DataTableColumn<SalaryAdvanceRow>[] = [
    {
      key: "num",
      header: "Advance #",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.advance_number}</p>
          <p className="text-xs text-slate-500">
            <DateTimeText value={row.request_date} mode="date" />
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
          <p className="text-xs text-slate-500">{row.reason}</p>
        </div>
      ),
    },
    {
      key: "amt",
      header: "Issued",
      align: "right",
      cell: (row) => <CurrencyText value={row.amount_inr} />,
    },
    {
      key: "emi",
      header: "EMI / Mo",
      align: "right",
      cell: (row) => <CurrencyText value={row.monthly_installment_inr} />,
    },
    {
      key: "bal",
      header: "Balance",
      align: "right",
      cell: (row) => <CurrencyText value={row.balance_inr} />,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "act",
      header: "Payout",
      align: "right",
      cell: (row) =>
        canApproveDisbursement && row.status === "pending" ? (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              const branchBank =
                bankAccounts.find((b) => b.branch_id === row.branch_id) ?? bankAccounts[0];
              setSelectedBankId(branchBank?.id ?? "");
              setDisburseTarget(row);
            }}
          >
            <Banknote className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            Disburse
          </Button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Salary Structures & Advances"
        description="Define Basic, HRA, statutory PF/PT/TDS templates and manage recoverable employee salary advances."
        actions={
          canManageSalary && employees.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setAdvOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Issue Advance
              </Button>
              <Button type="button" onClick={() => setStructOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Configure Structure
              </Button>
            </div>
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
        caption="Active employee salary structures"
        columns={structCols}
        rows={structures}
        rowKey={(r) => r.id}
        emptyMessage="No active salary structures configured yet."
      />

      <DataTable
        caption="Employee salary advances"
        columns={advCols}
        rows={advances}
        rowKey={(r) => r.id}
        emptyMessage="No salary advances recorded."
      />

      <ModalDialog
        open={structOpen}
        onClose={() => setStructOpen(false)}
        title="Configure Employee Salary Structure"
        description="Replaces any previous active template for the selected employee."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveStructure} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="ss-emp" className="text-sm font-medium text-slate-700">
                Employee
              </label>
              <select
                id="ss-emp"
                required
                value={structForm.employeeId}
                onChange={(e) => setStructForm((p) => ({ ...p, employeeId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.employee_code})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ss-eff" className="text-sm font-medium text-slate-700">
                Effective From (IST)
              </label>
              <Input
                id="ss-eff"
                type="date"
                required
                value={structForm.effectiveFrom}
                onChange={(e) => setStructForm((p) => ({ ...p, effectiveFrom: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <label htmlFor="ss-basic" className="text-xs font-medium text-slate-700">
                Basic (INR)
              </label>
              <Input
                id="ss-basic"
                type="number"
                min={0}
                value={structForm.basicInr}
                onChange={(e) => setStructForm((p) => ({ ...p, basicInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ss-hra" className="text-xs font-medium text-slate-700">
                HRA
              </label>
              <Input
                id="ss-hra"
                type="number"
                min={0}
                value={structForm.hraInr}
                onChange={(e) => setStructForm((p) => ({ ...p, hraInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ss-conv" className="text-xs font-medium text-slate-700">
                Conveyance
              </label>
              <Input
                id="ss-conv"
                type="number"
                min={0}
                value={structForm.conveyanceInr}
                onChange={(e) => setStructForm((p) => ({ ...p, conveyanceInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ss-spec" className="text-xs font-medium text-slate-700">
                Special Allow.
              </label>
              <Input
                id="ss-spec"
                type="number"
                min={0}
                value={structForm.specialAllowanceInr}
                onChange={(e) =>
                  setStructForm((p) => ({ ...p, specialAllowanceInr: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <label htmlFor="ss-pf" className="text-xs font-medium text-slate-700">
                PF (Employee)
              </label>
              <Input
                id="ss-pf"
                type="number"
                min={0}
                value={structForm.pfEmployeeInr}
                onChange={(e) => setStructForm((p) => ({ ...p, pfEmployeeInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ss-pt" className="text-xs font-medium text-slate-700">
                Prof. Tax
              </label>
              <Input
                id="ss-pt"
                type="number"
                min={0}
                value={structForm.ptInr}
                onChange={(e) => setStructForm((p) => ({ ...p, ptInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ss-tds" className="text-xs font-medium text-slate-700">
                TDS
              </label>
              <Input
                id="ss-tds"
                type="number"
                min={0}
                value={structForm.tdsInr}
                onChange={(e) => setStructForm((p) => ({ ...p, tdsInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ss-other" className="text-xs font-medium text-slate-700">
                Other Ded.
              </label>
              <Input
                id="ss-other"
                type="number"
                min={0}
                value={structForm.otherDeductionsInr}
                onChange={(e) =>
                  setStructForm((p) => ({ ...p, otherDeductionsInr: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setStructOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Structure"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={advOpen}
        onClose={() => setAdvOpen(false)}
        title="Record Salary Advance"
        description="Approved advances recover automatically across monthly payroll cycles."
      >
        <form onSubmit={handleCreateAdvance} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="adv-emp" className="text-sm font-medium text-slate-700">
              Employee
            </label>
            <select
              id="adv-emp"
              required
              value={advForm.employeeId}
              onChange={(e) => setAdvForm((p) => ({ ...p, employeeId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.employee_code})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="adv-date" className="text-xs font-medium text-slate-700">
                Date (IST)
              </label>
              <Input
                id="adv-date"
                type="date"
                required
                value={advForm.requestDate}
                onChange={(e) => setAdvForm((p) => ({ ...p, requestDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="adv-amt" className="text-xs font-medium text-slate-700">
                Amount (INR)
              </label>
              <Input
                id="adv-amt"
                type="number"
                min={1}
                required
                value={advForm.amountInr}
                onChange={(e) => setAdvForm((p) => ({ ...p, amountInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="adv-emi" className="text-xs font-medium text-slate-700">
                Monthly EMI
              </label>
              <Input
                id="adv-emi"
                type="number"
                min={1}
                required
                value={advForm.monthlyInstallmentInr}
                onChange={(e) =>
                  setAdvForm((p) => ({ ...p, monthlyInstallmentInr: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="adv-reason" className="text-sm font-medium text-slate-700">
              Reason
            </label>
            <Input
              id="adv-reason"
              required
              placeholder="e.g. Medical / relocation advance"
              value={advForm.reason}
              onChange={(e) => setAdvForm((p) => ({ ...p, reason: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdvOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Submit Advance"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(disburseTarget)}
        onClose={() => setDisburseTarget(null)}
        title="Disburse Salary Advance via Finance GL"
        description={
          disburseTarget
            ? `Posts DR 1410 Employee Salary Advances / CR Bank for ${disburseTarget.advance_number}.`
            : undefined
        }
      >
        <form onSubmit={handleDisburseAdvance} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="disb-bank" className="text-sm font-medium text-slate-700">
              Source Bank / Cash Account
            </label>
            <select
              id="disb-bank"
              required
              value={selectedBankId}
              onChange={(e) => setSelectedBankId(e.target.value)}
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
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDisburseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Posting..." : "Disburse & Post GL"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
