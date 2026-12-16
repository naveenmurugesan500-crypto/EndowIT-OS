"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Download, Pencil } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import type { FinancialPeriodRecord } from "@/modules/finance/accounts/queries";
import { updateBranchGstAction } from "@/modules/finance/reports/actions";
import type { GstBranchSummaryRow } from "@/modules/finance/reports/queries";
import { computeNetGstSummary, INDIAN_STATE_CODES } from "@/modules/finance/utils";

interface GstClientProps {
  rows: GstBranchSummaryRow[];
  periods: FinancialPeriodRecord[];
  canManageGst: boolean;
  canManagePeriods: boolean;
  canExport: boolean;
}

export function GstClient({
  rows,
  periods,
  canManageGst,
  canManagePeriods,
  canExport,
}: GstClientProps) {
  const router = useRouter();
  const [editTarget, setEditTarget] = React.useState<GstBranchSummaryRow | null>(null);
  const [gstin, setGstin] = React.useState("");
  const [stateCode, setStateCode] = React.useState("29");
  const [sacCode, setSacCode] = React.useState("999293");
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const totals = React.useMemo(() => {
    const sums = rows.reduce(
      (acc, r) => ({
        taxable: acc.taxable + r.net_taxable_sales_inr,
        outCgst: acc.outCgst + r.output_cgst_inr,
        outSgst: acc.outSgst + r.output_sgst_inr,
        outIgst: acc.outIgst + r.output_igst_inr,
        inCgst: acc.inCgst + r.input_cgst_inr,
        inSgst: acc.inSgst + r.input_sgst_inr,
        inIgst: acc.inIgst + r.input_igst_inr,
      }),
      { taxable: 0, outCgst: 0, outSgst: 0, outIgst: 0, inCgst: 0, inSgst: 0, inIgst: 0 }
    );
    return {
      taxable: sums.taxable,
      ...computeNetGstSummary({
        outputCgst: sums.outCgst,
        outputSgst: sums.outSgst,
        outputIgst: sums.outIgst,
        inputCgst: sums.inCgst,
        inputSgst: sums.inSgst,
        inputIgst: sums.inIgst,
      }),
    };
  }, [rows]);

  const submitGstConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setFormError(null);
    const st = INDIAN_STATE_CODES.find((s) => s.code === stateCode);
    setSaving(true);
    const res = await updateBranchGstAction({
      branchId: editTarget.branch_id,
      gstin,
      stateCode,
      stateName: st?.name ?? editTarget.state_name,
      defaultSacCode: sacCode,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setEditTarget(null);
    setFeedback({
      type: "ok",
      message: `Updated GST configuration for ${editTarget.branch_code}.`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<GstBranchSummaryRow>[] = [
    {
      key: "branch",
      header: "Branch & Registration",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">
            {row.branch_code} — {row.branch_name}
          </div>
          <div className="font-mono text-xs text-slate-500">
            GSTIN: {row.branch_gstin ?? "Not Set"} · POS {row.state_code} ({row.state_name}) · SAC{" "}
            {row.default_sac_code}
          </div>
        </div>
      ),
    },
    {
      key: "sales",
      header: "Net Taxable Sales",
      align: "right",
      cell: (row) => <CurrencyText value={row.net_taxable_sales_inr} className="font-mono text-xs" />,
    },
    {
      key: "out",
      header: "Output Tax (CGST/SGST/IGST)",
      align: "right",
      cell: (row) => (
        <div className="font-mono text-xs">
          <CurrencyText value={row.output_cgst_inr + row.output_sgst_inr + row.output_igst_inr} />
          <div className="text-[11px] text-slate-500">
            C: ₹{row.output_cgst_inr.toFixed(0)} · S: ₹{row.output_sgst_inr.toFixed(0)} · I: ₹
            {row.output_igst_inr.toFixed(0)}
          </div>
        </div>
      ),
    },
    {
      key: "itc",
      header: "Eligible Input ITC",
      align: "right",
      cell: (row) => (
        <div className="font-mono text-xs text-emerald-700">
          <CurrencyText value={row.input_cgst_inr + row.input_sgst_inr + row.input_igst_inr} />
        </div>
      ),
    },
    {
      key: "net",
      header: "Net GST Payable",
      align: "right",
      cell: (row) => {
        const net = computeNetGstSummary({
          outputCgst: row.output_cgst_inr,
          outputSgst: row.output_sgst_inr,
          outputIgst: row.output_igst_inr,
          inputCgst: row.input_cgst_inr,
          inputSgst: row.input_sgst_inr,
          inputIgst: row.input_igst_inr,
        });
        return (
          <CurrencyText
            value={net.netPositionInr}
            className="font-mono text-sm font-semibold text-slate-900"
          />
        );
      },
    },
    {
      key: "actions",
      header: "Config",
      align: "right",
      cell: (row) =>
        canManageGst ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setEditTarget(row);
              setGstin(row.branch_gstin ?? "");
              setStateCode(row.state_code);
              setSacCode(row.default_sac_code);
              setFormError(null);
            }}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Configure
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="GST Return Summary & Tax Periods"
        description="Consolidated GSTR-1 Output Tax (net of Credit Notes), GSTR-3B Input Tax Credit from vendor bills/expenses, and net liability by branch."
        actions={
          <>
            {canManagePeriods ? (
              <Link
                href="/finance/periods"
                className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                Manage Fiscal Periods ({periods.length})
              </Link>
            ) : null}
            {canExport ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => triggerDownload("/api/exports/gst_summary?format=xlsx")}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export GST Summary (XLSX)
              </Button>
            ) : null}
          </>
        }
      />

      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Net Taxable Sales
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={totals.taxable} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Output GST Liability
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-700">
              <CurrencyText value={totals.totalOutputGst} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Input Tax Credit (ITC)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">
              <CurrencyText value={totals.totalInputItc} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Net GST Payable / (Credit)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={totals.netPositionInr} />
            </p>
          </CardContent>
        </Card>
      </div>

      <DataTable
        caption="Branch-wise GST Output & Input Tax Credit Summary"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.branch_id}
        emptyMessage="No branches available."
      />

      <Card>
        <CardContent className="pt-5">
          <h2 className="text-base font-semibold text-slate-900">Active Financial Periods</h2>
          <div className="mt-3 flex flex-wrap gap-3">
            {periods.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="font-mono font-semibold text-slate-900">{p.code}</span>
                <span className="text-slate-600">{p.start_date} → {p.end_date}</span>
                <StatusBadge status={p.status} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <ModalDialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Configure GST — ${editTarget.branch_name}` : "Configure GST"}
        description="Update GSTIN, home state code for intra/inter-state supply detection, and default educational SAC code."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={submitGstConfig} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div>
            <Label htmlFor="gst-gstin">Branch GSTIN (15 Characters)</Label>
            <Input
              id="gst-gstin"
              placeholder="29ABCDE1234F1Z5"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="gst-state">Home State *</Label>
              <Select id="gst-state" value={stateCode} onChange={(e) => setStateCode(e.target.value)}>
                {INDIAN_STATE_CODES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="gst-sac">Default SAC Code *</Label>
              <Input id="gst-sac" required value={sacCode} onChange={(e) => setSacCode(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Tax Config"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
