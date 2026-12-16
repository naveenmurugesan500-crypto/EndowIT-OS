"use client";

import * as React from "react";
import { Download, FileText, Mail, Printer, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Button } from "@/components/ui/button";
import { triggerDownload } from "@/lib/utils/download";
import { sendPayslipEmailAction } from "@/modules/hr/payslips/actions";
import type { PayrollRunRow } from "@/modules/hr/payroll/queries";

interface PayslipsClientProps {
  payslips: PayrollRunRow[];
  canExport: boolean;
  canSendEmail?: boolean;
}

export function PayslipsClient({
  payslips,
  canExport,
  canSendEmail = false,
}: PayslipsClientProps) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<PayrollRunRow | null>(null);
  const [search, setSearch] = React.useState("");
  const [sendingId, setSendingId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleSendEmail = async (runId: string) => {
    setSendingId(runId);
    setFeedback(null);
    const res = await sendPayslipEmailAction({ runId });
    setSendingId(null);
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

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payslips;
    return payslips.filter(
      (p) =>
        p.employee_name.toLowerCase().includes(q) ||
        (p.payslip_number ?? "").toLowerCase().includes(q) ||
        p.month_year.includes(q)
    );
  }, [payslips, search]);

  const columns: DataTableColumn<PayrollRunRow>[] = [
    {
      key: "num",
      header: "Payslip #",
      cell: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {row.payslip_number ?? "SLIP"}
          </p>
          <p className="text-xs text-slate-500">{row.month_year}</p>
        </div>
      ),
    },
    {
      key: "emp",
      header: "Employee",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.employee_name}</p>
          <p className="text-xs text-slate-500">
            {row.employee_code} · {row.designation}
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
      header: "Gross Earnings",
      align: "right",
      cell: (row) => <CurrencyText value={row.basic_inr + row.allowances_inr} />,
    },
    {
      key: "net",
      header: "Net Take-Home",
      align: "right",
      cell: (row) => (
        <span className="font-semibold text-emerald-700">
          <CurrencyText value={row.net_pay_inr} />
        </span>
      ),
    },
    {
      key: "status",
      header: "Payroll / Email",
      cell: (row) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} />
          <p className="text-[11px] text-slate-500">
            Email: {row.email_status ? row.email_status.replace(/_/g, " ") : "pending"}
          </p>
        </div>
      ),
    },
    {
      key: "view",
      header: "Payslip",
      align: "right",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {(row.status === "approved" || row.status === "paid") && (
            <a
              href={`/api/hr/payslips/${row.id}/pdf`}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              PDF
            </a>
          )}
          {canSendEmail &&
            (row.status === "approved" || row.status === "paid") &&
            row.email_status !== "sent" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={sendingId === row.id}
                onClick={() => handleSendEmail(row.id)}
              >
                {row.email_status ? (
                  <RefreshCw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Mail className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                )}
                {sendingId === row.id ? "..." : row.email_status ? "Retry" : "Email"}
              </Button>
            )}
          <Button type="button" size="sm" variant="outline" onClick={() => setSelected(row)}>
            <FileText className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            View
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Payslips"
        description="Download finalized PDF payslips, track automatic email deliveries, and inspect statutory deductions."
      />

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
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
        caption="Generated employee payslips"
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search payslip #, month, or employee..."
        onExportCsv={canExport ? () => triggerDownload("/api/exports/payroll?format=csv") : undefined}
        onExportXlsx={canExport ? () => triggerDownload("/api/exports/payroll?format=xlsx") : undefined}
        emptyMessage="No posted payslips available yet."
      />

      <ModalDialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `EndowIT Academy Payslip — ${selected.month_year}` : "Payslip"}
        description={
          selected
            ? `${selected.payslip_number ?? ""} · ${selected.branch_name ?? "Main Campus"}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <p className="text-slate-500">Employee</p>
                <p className="font-semibold text-slate-900">
                  {selected.employee_name} ({selected.employee_code})
                </p>
                <p className="text-slate-600">
                  {selected.designation} · {selected.department}
                </p>
              </div>
              <div className="text-right">
                <p className="text-slate-500">Settlement Details</p>
                <p className="font-medium text-slate-900">
                  Paid Days: {selected.paid_days} / {selected.working_days} (LOP: {selected.lop_days}d)
                </p>
                <p className="text-slate-600">
                  PAN: {selected.pan_masked ?? "—"} · A/C:{" "}
                  {selected.bank_account_last4 ? `••••${selected.bank_account_last4}` : "—"}
                </p>
                {selected.paid_on && (
                  <p className="text-slate-600">
                    Paid On: <DateTimeText value={selected.paid_on} mode="date" />
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Earnings
                </h2>
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span>Basic Salary</span>
                    <CurrencyText value={selected.basic_inr} />
                  </div>
                  <div className="flex justify-between">
                    <span>HRA</span>
                    <CurrencyText value={selected.hra_inr} />
                  </div>
                  <div className="flex justify-between">
                    <span>Other Allowances</span>
                    <CurrencyText value={selected.other_allowances_inr} />
                  </div>
                  <div className="flex justify-between">
                    <span>Incentives & Overtime</span>
                    <CurrencyText value={selected.incentives_inr + selected.overtime_pay_inr} />
                  </div>
                  <div className="flex justify-between">
                    <span>Approved Reimbursements</span>
                    <CurrencyText value={selected.reimbursements_inr} />
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 font-semibold text-slate-900">
                    <span>Gross Earnings</span>
                    <CurrencyText value={selected.basic_inr + selected.allowances_inr} />
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3">
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Deductions
                </h2>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-slate-500">
                    <span>LOP Proration Reduction</span>
                    <CurrencyText value={selected.lop_deduction_inr} />
                  </div>
                  <div className="flex justify-between">
                    <span>Provident Fund (PF)</span>
                    <CurrencyText value={selected.pf_deduction_inr} />
                  </div>
                  <div className="flex justify-between">
                    <span>Professional Tax (PT)</span>
                    <CurrencyText value={selected.pt_deduction_inr} />
                  </div>
                  <div className="flex justify-between">
                    <span>Income Tax (TDS)</span>
                    <CurrencyText value={selected.tds_deduction_inr} />
                  </div>
                  <div className="flex justify-between">
                    <span>Advance Recovery & Other</span>
                    <CurrencyText
                      value={selected.advance_deduction_inr + selected.other_deductions_inr}
                    />
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 font-semibold text-slate-900">
                    <span>Total Deductions</span>
                    <CurrencyText value={selected.deductions_inr} />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 px-4 py-3">
              <div>
                <p className="text-xs font-medium text-emerald-800">Net Take-Home Pay (INR)</p>
                <p className="text-xl font-bold text-emerald-900">
                  <CurrencyText value={selected.net_pay_inr} />
                </p>
              </div>
              <div className="flex gap-2">
                {(selected.status === "approved" || selected.status === "paid") && (
                  <a
                    href={`/api/hr/payslips/${selected.id}/pdf`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download PDF
                  </a>
                )}
                <Button type="button" variant="outline" onClick={() => window.print()}>
                  <Printer className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Print Payslip
                </Button>
                <Button type="button" onClick={() => setSelected(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
