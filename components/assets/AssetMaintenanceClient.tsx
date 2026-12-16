"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Banknote, CheckCircle2, Play, Plus, XCircle } from "lucide-react";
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
  postAssetFinanceEntryAction,
  scheduleAssetMaintenanceAction,
  transitionAssetMaintenanceAction,
} from "@/modules/assets/actions";
import type { AssetMaintenanceRow } from "@/modules/assets/queries";
import type { BankAccountOption } from "@/modules/hr/payroll/queries";

interface AssetMaintenanceClientProps {
  tickets: AssetMaintenanceRow[];
  assets: Array<{ id: string; asset_code: string; asset_name: string; status: string }>;
  bankAccounts: BankAccountOption[];
  canManage: boolean;
  canPostFinance: boolean;
}

export function AssetMaintenanceClient({
  tickets,
  assets,
  bankAccounts,
  canManage,
  canPostFinance,
}: AssetMaintenanceClientProps) {
  const router = useRouter();
  const todayIst = getISTTodayISO();
  const [schedOpen, setSchedOpen] = React.useState(false);
  const [completeTarget, setCompleteTarget] = React.useState<AssetMaintenanceRow | null>(null);
  const [financeTarget, setFinanceTarget] = React.useState<AssetMaintenanceRow | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [schedForm, setSchedForm] = React.useState({
    assetId: assets[0]?.id ?? "",
    maintenanceCategory: "repair" as
      | "preventive"
      | "repair"
      | "hardware_upgrade"
      | "warranty_claim"
      | "calibration"
      | "other",
    serviceProvider: "",
    problemDescription: "",
    scheduledDate: todayIst,
    repairCostInr: "0",
    startImmediately: true,
    financeAlreadyRecorded: false,
  });

  const [completeForm, setCompleteForm] = React.useState({
    serviceDate: todayIst,
    nextServiceDate: "",
    repairCostInr: "0",
    completionNotes: "",
  });

  const [finForm, setFinForm] = React.useState({
    bankAccountId: bankAccounts[0]?.id ?? "",
    postingDate: todayIst,
  });

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await scheduleAssetMaintenanceAction({
      ...schedForm,
      repairCostInr: Number(schedForm.repairCostInr || 0),
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setSchedOpen(false);
    setSchedForm((p) => ({ ...p, serviceProvider: "", problemDescription: "" }));
    setFeedback({
      type: "ok",
      text: schedForm.startImmediately
        ? "Maintenance started and asset marked Under Maintenance."
        : "Maintenance scheduled.",
    });
    router.refresh();
  };

  const handleSimpleTransition = async (
    maintenanceId: string,
    nextStatus: "in_progress" | "cancelled"
  ) => {
    setSaving(true);
    setFeedback(null);
    const res = await transitionAssetMaintenanceAction({
      maintenanceId,
      nextStatus,
      serviceDate: todayIst,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: "ok",
      text:
        nextStatus === "in_progress"
          ? "Asset moved to Maintenance workshop."
          : "Maintenance ticket cancelled.",
    });
    router.refresh();
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    setSaving(true);
    setFeedback(null);
    const res = await transitionAssetMaintenanceAction({
      maintenanceId: completeTarget.id,
      nextStatus: "completed",
      serviceDate: completeForm.serviceDate,
      nextServiceDate: completeForm.nextServiceDate || "",
      repairCostInr: Number(completeForm.repairCostInr || 0),
      completionNotes: completeForm.completionNotes,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setCompleteTarget(null);
    setFeedback({
      type: "ok",
      text: "Maintenance completed and equipment restored to Available status.",
    });
    router.refresh();
  };

  const handlePostFinance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!financeTarget) return;
    setSaving(true);
    setFeedback(null);
    const res = await postAssetFinanceEntryAction({
      kind: "maintenance",
      recordId: financeTarget.id,
      bankAccountId: finForm.bankAccountId,
      postingDate: finForm.postingDate,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFinanceTarget(null);
    setFeedback({
      type: "ok",
      text: `Posted repair expense journal ${res.data.entryNumber} (DR 5610 / CR Bank).`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<AssetMaintenanceRow>[] = [
    {
      key: "asset",
      header: "Asset",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.asset_name}</p>
          <p className="font-mono text-xs text-slate-500">{row.asset_code}</p>
        </div>
      ),
    },
    {
      key: "issue",
      header: "Service / Provider",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-800">{row.service_provider}</p>
          <p className="text-xs text-slate-500">
            {row.maintenance_category.replace("_", " ")} · {row.problem_description}
          </p>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Service / Next Due",
      cell: (row) => (
        <div className="text-xs text-slate-700">
          <DateTimeText value={row.service_date ?? row.scheduled_date} mode="date" />
          {row.next_service_date && (
            <p className="text-slate-500">
              Next: <DateTimeText value={row.next_service_date} mode="date" />
            </p>
          )}
        </div>
      ),
    },
    {
      key: "cost",
      header: "Repair Cost",
      align: "right",
      cell: (row) => <CurrencyText value={row.repair_cost_inr} />,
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
        <div className="flex flex-wrap justify-end gap-1.5">
          {canManage && row.status === "scheduled" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => handleSimpleTransition(row.id, "in_progress")}
            >
              <Play className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Start
            </Button>
          )}
          {canManage && (row.status === "scheduled" || row.status === "in_progress") && (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setCompleteForm({
                    serviceDate: todayIst,
                    nextServiceDate: "",
                    repairCostInr: String(row.repair_cost_inr),
                    completionNotes: "",
                  });
                  setCompleteTarget(row);
                }}
              >
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Complete
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => handleSimpleTransition(row.id, "cancelled")}
              >
                <XCircle className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </Button>
            </>
          )}
          {canPostFinance &&
            row.status === "completed" &&
            !row.finance_already_recorded &&
            !row.journal_entry_id &&
            row.repair_cost_inr > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const branchBank =
                    bankAccounts.find((b) => b.branch_id === row.branch_id) ?? bankAccounts[0];
                  setFinForm({ bankAccountId: branchBank?.id ?? "", postingDate: todayIst });
                  setFinanceTarget(row);
                }}
              >
                <Banknote className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Post GL
              </Button>
            )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Asset Maintenance & Repairs"
        description="Log service tickets, automatically lock equipment under maintenance, restore availability upon completion, and optionally post repair costs to Finance GL."
        actions={
          canManage ? (
            <Button
              type="button"
              disabled={assets.length === 0}
              onClick={() => {
                setSchedForm((p) => ({ ...p, assetId: assets[0]?.id ?? "" }));
                setSchedOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Log Maintenance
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
        caption="Asset repair and service register"
        columns={columns}
        rows={tickets}
        rowKey={(r) => r.id}
        emptyMessage="No maintenance records logged yet."
      />

      <ModalDialog
        open={schedOpen}
        onClose={() => setSchedOpen(false)}
        title="Log Maintenance / Repair Ticket"
      >
        <form onSubmit={handleSchedule} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="mnt-asset" className="text-sm font-medium text-slate-700">
              Asset
            </label>
            <select
              id="mnt-asset"
              required
              value={schedForm.assetId}
              onChange={(e) => setSchedForm((p) => ({ ...p, assetId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.asset_code} — {a.asset_name} ({a.status})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="mnt-cat" className="text-sm font-medium text-slate-700">
                Category
              </label>
              <select
                id="mnt-cat"
                value={schedForm.maintenanceCategory}
                onChange={(e) =>
                  setSchedForm((p) => ({
                    ...p,
                    maintenanceCategory: e.target.value as
                      | "preventive"
                      | "repair"
                      | "hardware_upgrade"
                      | "warranty_claim"
                      | "calibration"
                      | "other",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="repair">Repair</option>
                <option value="preventive">Preventive Servicing</option>
                <option value="hardware_upgrade">Hardware Upgrade</option>
                <option value="warranty_claim">Warranty Claim</option>
                <option value="calibration">Calibration</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="mnt-date" className="text-sm font-medium text-slate-700">
                Date (IST)
              </label>
              <Input
                id="mnt-date"
                type="date"
                required
                value={schedForm.scheduledDate}
                onChange={(e) => setSchedForm((p) => ({ ...p, scheduledDate: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="mnt-prov" className="text-sm font-medium text-slate-700">
                Service Provider
              </label>
              <Input
                id="mnt-prov"
                required
                placeholder="Authorized Service Center"
                value={schedForm.serviceProvider}
                onChange={(e) => setSchedForm((p) => ({ ...p, serviceProvider: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="mnt-cost" className="text-sm font-medium text-slate-700">
                Estimated Cost (INR)
              </label>
              <Input
                id="mnt-cost"
                type="number"
                min={0}
                step="0.01"
                value={schedForm.repairCostInr}
                onChange={(e) => setSchedForm((p) => ({ ...p, repairCostInr: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="mnt-prob" className="text-sm font-medium text-slate-700">
              Problem Description
            </label>
            <Input
              id="mnt-prob"
              required
              placeholder="Describe hardware fault or servicing work"
              value={schedForm.problemDescription}
              onChange={(e) =>
                setSchedForm((p) => ({ ...p, problemDescription: e.target.value }))
              }
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              id="mnt-start"
              type="checkbox"
              checked={schedForm.startImmediately}
              onChange={(e) => setSchedForm((p) => ({ ...p, startImmediately: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300"
            />
            <label htmlFor="mnt-start" className="text-xs text-slate-700">
              Move asset to Under Maintenance immediately
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSchedOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Submit Maintenance"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        title="Complete Maintenance & Restore Availability"
        description={
          completeTarget
            ? `Confirms completion for ${completeTarget.asset_code} (${completeTarget.service_provider}).`
            : undefined
        }
      >
        <form onSubmit={handleComplete} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="cmp-sdate" className="text-xs font-medium text-slate-700">
                Service Date
              </label>
              <Input
                id="cmp-sdate"
                type="date"
                required
                value={completeForm.serviceDate}
                onChange={(e) => setCompleteForm((p) => ({ ...p, serviceDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cmp-next" className="text-xs font-medium text-slate-700">
                Next Service Due
              </label>
              <Input
                id="cmp-next"
                type="date"
                value={completeForm.nextServiceDate}
                onChange={(e) =>
                  setCompleteForm((p) => ({ ...p, nextServiceDate: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cmp-cost" className="text-xs font-medium text-slate-700">
                Final Cost (INR)
              </label>
              <Input
                id="cmp-cost"
                type="number"
                min={0}
                step="0.01"
                value={completeForm.repairCostInr}
                onChange={(e) => setCompleteForm((p) => ({ ...p, repairCostInr: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cmp-notes" className="text-sm font-medium text-slate-700">
              Completion Notes
            </label>
            <Input
              id="cmp-notes"
              placeholder="Service report or parts replaced"
              value={completeForm.completionNotes}
              onChange={(e) => setCompleteForm((p) => ({ ...p, completionNotes: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCompleteTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Completing..." : "Complete & Restore Asset"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(financeTarget)}
        onClose={() => setFinanceTarget(null)}
        title="Post Maintenance Expense to Finance GL"
        description={
          financeTarget
            ? `Posts DR 5610 Equipment Repairs & Maintenance / CR Bank for ₹${financeTarget.repair_cost_inr.toLocaleString("en-IN")}.`
            : undefined
        }
      >
        <form onSubmit={handlePostFinance} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="fmnt-bank" className="text-sm font-medium text-slate-700">
              Bank / Cash Account
            </label>
            <select
              id="fmnt-bank"
              required
              value={finForm.bankAccountId}
              onChange={(e) => setFinForm((p) => ({ ...p, bankAccountId: e.target.value }))}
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
            <label htmlFor="fmnt-date" className="text-sm font-medium text-slate-700">
              Posting Date (IST)
            </label>
            <Input
              id="fmnt-date"
              type="date"
              required
              value={finForm.postingDate}
              onChange={(e) => setFinForm((p) => ({ ...p, postingDate: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFinanceTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Posting..." : "Post Repair Expense GL"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
