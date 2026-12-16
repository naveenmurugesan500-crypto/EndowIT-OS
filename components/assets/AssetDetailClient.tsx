"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArrowLeft, Banknote, Download, Trash2, Upload } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import {
  archiveOrRetireAssetAction,
  deleteAssetDocumentAction,
  postAssetFinanceEntryAction,
  uploadAssetDocumentAction,
} from "@/modules/assets/actions";
import type {
  AssetAssignmentRow,
  AssetDocumentRow,
  AssetMaintenanceRow,
  AssetRow,
  AssetTransferRow,
} from "@/modules/assets/queries";
import type { BankAccountOption } from "@/modules/hr/payroll/queries";

interface AssetDetailClientProps {
  asset: AssetRow;
  assignments: AssetAssignmentRow[];
  transfers: AssetTransferRow[];
  maintenance: AssetMaintenanceRow[];
  documents: AssetDocumentRow[];
  activities: Array<{ id: string; activity_type: string; summary: string; created_at: string }>;
  bankAccounts: BankAccountOption[];
  canEdit: boolean;
  canArchive: boolean;
  canPostFinance: boolean;
}

export function AssetDetailClient({
  asset,
  assignments,
  transfers,
  maintenance,
  documents,
  activities,
  bankAccounts,
  canEdit,
  canArchive,
  canPostFinance,
}: AssetDetailClientProps) {
  const router = useRouter();
  const [docType, setDocType] = React.useState("purchase_invoice");
  const [docTitle, setDocTitle] = React.useState("");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [retireConfirmOpen, setRetireConfirmOpen] = React.useState(false);
  const [financeOpen, setFinanceOpen] = React.useState(false);
  const [finBankId, setFinBankId] = React.useState(
    bankAccounts.find((b) => b.branch_id === asset.branch_id)?.id ?? bankAccounts[0]?.id ?? ""
  );
  const [finDate, setFinDate] = React.useState(getISTTodayISO());
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setFeedback({ type: "err", text: "Choose a file first." });
      return;
    }
    setUploading(true);
    setFeedback(null);
    const fd = new FormData();
    fd.append("assetId", asset.id);
    fd.append("docType", docType);
    fd.append("title", docTitle.trim() || selectedFile.name);
    fd.append("file", selectedFile);
    const res = await uploadAssetDocumentAction(fd);
    setUploading(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setDocTitle("");
    setSelectedFile(null);
    setFeedback({ type: "ok", text: "Attachment uploaded to private asset vault." });
    router.refresh();
  };

  const handleDeleteDoc = async (docId: string) => {
    setFeedback(null);
    const res = await deleteAssetDocumentAction({ docId, assetId: asset.id });
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "Attachment deleted." });
    router.refresh();
  };

  const handleRetire = async () => {
    setSaving(true);
    setFeedback(null);
    const res = await archiveOrRetireAssetAction({ assetId: asset.id, mode: "retire" });
    setSaving(false);
    setRetireConfirmOpen(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "Asset marked as retired." });
    router.refresh();
  };

  const handlePostPurchaseFinance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finBankId) return;
    setSaving(true);
    setFeedback(null);
    const res = await postAssetFinanceEntryAction({
      kind: "purchase",
      recordId: asset.id,
      bankAccountId: finBankId,
      postingDate: finDate,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFinanceOpen(false);
    setFeedback({
      type: "ok",
      text: `Posted asset capitalization journal ${res.data.entryNumber} (DR 1500 Fixed Assets / CR Bank).`,
    });
    router.refresh();
  };

  const canPostPurchaseGl =
    canPostFinance &&
    !asset.finance_already_recorded &&
    !asset.purchase_journal_entry_id &&
    asset.purchase_cost_inr > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${asset.asset_name} (${asset.asset_code})`}
        description={`${asset.category_name} · ${asset.branch_name ?? "Campus"} · ${asset.location ?? "No room specified"}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {canPostPurchaseGl && (
              <Button type="button" variant="outline" onClick={() => setFinanceOpen(true)}>
                <Banknote className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Post Purchase to Finance GL
              </Button>
            )}
            {canArchive && asset.status !== "retired" && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setRetireConfirmOpen(true)}
              >
                <Archive className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Retire Asset
              </Button>
            )}
            <Link
              href="/assets/register"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Register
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
              Hardware & Custody
              <StatusBadge status={asset.status} />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Brand / Model</span>
              <span className="font-medium text-slate-900">
                {[asset.brand, asset.model].filter(Boolean).join(" ") || "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Serial Number</span>
              <span className="font-mono text-slate-900">{asset.serial_number ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Condition</span>
              <StatusBadge status={asset.condition} />
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Department</span>
              <span className="font-medium text-slate-900">{asset.department_name ?? "Shared"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Current Holder</span>
              <span className="font-medium text-slate-900">
                {asset.assigned_employee_name
                  ? `${asset.assigned_employee_name} (${asset.assigned_employee_code})`
                  : "Unassigned"}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Purchase & Finance Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Purchase Date</span>
              {asset.purchase_date ? (
                <DateTimeText value={asset.purchase_date} mode="date" />
              ) : (
                <span>—</span>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Purchase Cost</span>
              <span className="font-semibold text-slate-900">
                <CurrencyText value={asset.purchase_cost_inr} />
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Vendor</span>
              <span className="font-medium text-slate-900">{asset.vendor_name ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">GL Accounting</span>
              <span className="text-xs font-medium text-slate-700">
                {asset.purchase_journal_entry_id
                  ? "Posted to Finance GL (1500)"
                  : asset.finance_already_recorded
                    ? "Recorded via AP/Expense"
                    : "Not yet posted"}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              Warranty Coverage
              {asset.warranty_status !== "none" && (
                <StatusBadge
                  status={asset.warranty_status === "expiring_30" || asset.warranty_status === "expiring_60" ? "expiring_soon" : asset.warranty_status}
                  label={
                    asset.warranty_status === "expiring_30"
                      ? `≤30d (${asset.warranty_days_remaining}d)`
                      : asset.warranty_status === "expiring_60"
                        ? `≤60d (${asset.warranty_days_remaining}d)`
                        : undefined
                  }
                />
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Provider</span>
              <span className="font-medium text-slate-900">{asset.warranty_provider ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Reference #</span>
              <span className="font-mono text-slate-900">{asset.warranty_reference_no ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Start Date</span>
              {asset.warranty_start_date ? (
                <DateTimeText value={asset.warranty_start_date} mode="date" />
              ) : (
                <span>—</span>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Expiry Date</span>
              {asset.warranty_end_date ? (
                <DateTimeText value={asset.warranty_end_date} mode="date" />
              ) : (
                <span>—</span>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Private Asset Documents & Photos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {canEdit && (
            <form
              onSubmit={handleUpload}
              className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4 sm:items-end"
            >
              <div className="space-y-1">
                <label htmlFor="adoc-type" className="text-xs font-medium text-slate-700">
                  Attachment Type
                </label>
                <select
                  id="adoc-type"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm"
                >
                  <option value="purchase_invoice">Purchase Invoice</option>
                  <option value="asset_image">Asset Photo</option>
                  <option value="warranty_card">Warranty Card</option>
                  <option value="maintenance_invoice">Service Invoice</option>
                  <option value="handover_form">Handover Form</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="adoc-title" className="text-xs font-medium text-slate-700">
                  Title
                </label>
                <Input
                  id="adoc-title"
                  placeholder="e.g. Dell Tax Invoice"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="adoc-file" className="text-xs font-medium text-slate-700">
                  File (PDF/Image, max 10MB)
                </label>
                <input
                  id="adoc-file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-slate-900 file:px-2.5 file:py-1.5 file:text-xs file:font-medium file:text-white"
                />
              </div>
              <Button type="submit" disabled={uploading}>
                <Upload className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {uploading ? "Uploading..." : "Upload File"}
              </Button>
            </form>
          )}

          {documents.length === 0 ? (
            <p className="text-sm text-slate-500">No invoices or photos uploaded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {documents.map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{doc.title}</p>
                    <p className="text-xs text-slate-500">
                      {doc.doc_type.replace("_", " ")} · {(doc.file_size_bytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/assets/${asset.id}/documents/${doc.id}?download=1`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download (60s Signed URL)
                    </a>
                    {canEdit && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`Delete ${doc.title}`}
                        onClick={() => handleDeleteDoc(doc.id)}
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assignment & Transfer Timeline</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {assignments.map((a) => (
              <div key={a.id} className="flex justify-between border-b border-slate-100 pb-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    {a.employee_name} ({a.employee_code})
                  </p>
                  <p className="text-slate-500">
                    Issued: {a.assigned_date} · Returned: {a.returned_date ?? "Active"}
                  </p>
                </div>
                <StatusBadge status={a.status} />
              </div>
            ))}
            {transfers.map((t) => (
              <div key={t.id} className="flex justify-between border-b border-slate-100 pb-2">
                <div>
                  <p className="font-semibold text-slate-900 capitalize">
                    {t.transfer_type.replace(/_/g, " ")} transfer
                  </p>
                  <p className="text-slate-500">{t.remarks ?? t.transfer_date}</p>
                </div>
                <StatusBadge status={t.status} />
              </div>
            ))}
            {assignments.length === 0 && transfers.length === 0 && (
              <p className="text-slate-500">No assignments or transfers recorded yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Maintenance & Lifecycle Activity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {maintenance.map((m) => (
              <div key={m.id} className="flex justify-between border-b border-slate-100 pb-2">
                <div>
                  <p className="font-semibold text-slate-900">{m.service_provider}</p>
                  <p className="text-slate-500">
                    {m.problem_description} · <CurrencyText value={m.repair_cost_inr} />
                  </p>
                </div>
                <StatusBadge status={m.status} />
              </div>
            ))}
            {activities.map((act) => (
              <div key={act.id} className="flex justify-between text-slate-600">
                <span>{act.summary}</span>
                <DateTimeText value={act.created_at} mode="datetime" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={retireConfirmOpen}
        onCancel={() => setRetireConfirmOpen(false)}
        onConfirm={handleRetire}
        loading={saving}
        title="Retire Equipment"
        message={`Mark ${asset.asset_name} (${asset.asset_code}) as retired? Retired assets cannot be assigned or transferred.`}
        confirmLabel="Retire Asset"
        destructive
      />

      <ModalDialog
        open={financeOpen}
        onClose={() => setFinanceOpen(false)}
        title="Post Asset Purchase to Finance GL"
        description={`Posts DR 1500 Fixed Assets & IT Equipment / CR Bank for ₹${asset.purchase_cost_inr.toLocaleString("en-IN")}.`}
      >
        <form onSubmit={handlePostPurchaseFinance} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="fin-ast-bank" className="text-sm font-medium text-slate-700">
              Source Bank / Cash Account
            </label>
            <select
              id="fin-ast-bank"
              required
              value={finBankId}
              onChange={(e) => setFinBankId(e.target.value)}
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
            <label htmlFor="fin-ast-date" className="text-sm font-medium text-slate-700">
              Posting Date (IST)
            </label>
            <Input
              id="fin-ast-date"
              type="date"
              required
              value={finDate}
              onChange={(e) => setFinDate(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFinanceOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Posting..." : "Post GL Journal"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
