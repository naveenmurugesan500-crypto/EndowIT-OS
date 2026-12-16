"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, X } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import {
  cancelAssetTransferAction,
  confirmAssetTransferAction,
  requestAssetTransferAction,
} from "@/modules/assets/actions";
import type { AssetTransferRow } from "@/modules/assets/queries";
import type { BranchOption } from "@/modules/academics/branches/queries";
import type { EmployeeOption } from "@/modules/hr/employees/queries";

interface AssetTransfersClientProps {
  transfers: AssetTransferRow[];
  assets: Array<{
    id: string;
    asset_code: string;
    asset_name: string;
    branch_id: string;
    department_id: string | null;
    location: string | null;
    current_assigned_employee_id: string | null;
    status: string;
  }>;
  branches: BranchOption[];
  departments: Array<{ id: string; name: string }>;
  employees: EmployeeOption[];
  canManage: boolean;
}

export function AssetTransfersClient({
  transfers,
  assets,
  branches,
  departments,
  employees,
  canManage,
}: AssetTransfersClientProps) {
  const router = useRouter();
  const todayIst = getISTTodayISO();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = React.useState({
    assetId: assets[0]?.id ?? "",
    transferType: "location" as "employee_to_employee" | "department" | "branch" | "location",
    transferDate: todayIst,
    toBranchId: branches[0]?.id ?? "",
    toDepartmentId: departments[0]?.id ?? "",
    toEmployeeId: employees[0]?.id ?? "",
    toLocation: "",
    remarks: "",
  });

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await requestAssetTransferAction({
      assetId: form.assetId,
      transferType: form.transferType,
      transferDate: form.transferDate,
      toBranchId: form.transferType === "branch" ? form.toBranchId || null : null,
      toDepartmentId: form.transferType === "department" ? form.toDepartmentId || null : null,
      toEmployeeId:
        form.transferType === "employee_to_employee" ? form.toEmployeeId || null : null,
      toLocation: form.toLocation,
      remarks: form.remarks,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setOpen(false);
    setForm((p) => ({ ...p, toLocation: "", remarks: "" }));
    setFeedback({ type: "ok", text: "Transfer request recorded. Confirm to commit changes." });
    router.refresh();
  };

  const handleConfirm = async (transferId: string) => {
    setSaving(true);
    setFeedback(null);
    const res = await confirmAssetTransferAction(transferId);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "Asset transfer confirmed atomically." });
    router.refresh();
  };

  const handleCancel = async (transferId: string) => {
    setSaving(true);
    setFeedback(null);
    const res = await cancelAssetTransferAction(transferId);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "Pending transfer cancelled." });
    router.refresh();
  };

  const columns: DataTableColumn<AssetTransferRow>[] = [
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
      key: "type",
      header: "Transfer Type",
      cell: (row) => (
        <div>
          <p className="font-medium capitalize text-slate-800">
            {row.transfer_type.replace(/_/g, " ")}
          </p>
          <p className="text-xs text-slate-500">
            <DateTimeText value={row.transfer_date} mode="date" />
          </p>
        </div>
      ),
    },
    {
      key: "route",
      header: "Source → Destination",
      cell: (row) => {
        const from =
          row.from_employee_name ||
          row.from_department_name ||
          row.from_location ||
          row.from_branch_name ||
          "—";
        const to =
          row.to_employee_name ||
          row.to_department_name ||
          row.to_location ||
          row.to_branch_name ||
          "—";
        return (
          <div className="text-xs text-slate-700">
            <span>{from}</span> → <strong className="text-slate-900">{to}</strong>
            {row.remarks && <p className="text-slate-500">{row.remarks}</p>}
          </div>
        );
      },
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
      cell: (row) =>
        canManage && row.status === "pending" ? (
          <div className="flex justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => handleConfirm(row.id)}
            >
              <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Confirm
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => handleCancel(row.id)}
            >
              <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Asset Transfers"
        description="Coordinate and confirm employee handovers, department reallocations, classroom room moves, and inter-branch transfers."
        actions={
          canManage ? (
            <Button
              type="button"
              disabled={assets.length === 0}
              onClick={() => {
                setForm((p) => ({
                  ...p,
                  assetId: assets[0]?.id ?? "",
                  toBranchId: branches[0]?.id ?? "",
                  toDepartmentId: departments[0]?.id ?? "",
                  toEmployeeId: employees[0]?.id ?? "",
                }));
                setOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Request Transfer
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
        caption="Asset movement and transfer history"
        columns={columns}
        rows={transfers}
        rowKey={(r) => r.id}
        emptyMessage="No asset transfers recorded yet."
      />

      <ModalDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Request Asset Transfer"
        description="Pending transfers update equipment locations, departments, and staff assignments only when confirmed."
      >
        <form onSubmit={handleRequest} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="tr-asset" className="text-sm font-medium text-slate-700">
              Asset
            </label>
            <select
              id="tr-asset"
              required
              value={form.assetId}
              onChange={(e) => setForm((p) => ({ ...p, assetId: e.target.value }))}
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
              <label htmlFor="tr-type" className="text-sm font-medium text-slate-700">
                Transfer Type
              </label>
              <select
                id="tr-type"
                value={form.transferType}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    transferType: e.target.value as
                      | "employee_to_employee"
                      | "department"
                      | "branch"
                      | "location",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="location">Classroom / Location Move</option>
                <option value="department">Department Transfer</option>
                <option value="employee_to_employee">Employee Handover</option>
                <option value="branch">Branch Transfer</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tr-date" className="text-sm font-medium text-slate-700">
                Transfer Date (IST)
              </label>
              <Input
                id="tr-date"
                type="date"
                required
                value={form.transferDate}
                onChange={(e) => setForm((p) => ({ ...p, transferDate: e.target.value }))}
              />
            </div>
          </div>

          {form.transferType === "employee_to_employee" && (
            <div className="space-y-1.5">
              <label htmlFor="tr-emp" className="text-sm font-medium text-slate-700">
                Receiving Employee
              </label>
              <select
                id="tr-emp"
                value={form.toEmployeeId}
                onChange={(e) => setForm((p) => ({ ...p, toEmployeeId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.employee_code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.transferType === "department" && (
            <div className="space-y-1.5">
              <label htmlFor="tr-dept" className="text-sm font-medium text-slate-700">
                Destination Department
              </label>
              <select
                id="tr-dept"
                value={form.toDepartmentId}
                onChange={(e) => setForm((p) => ({ ...p, toDepartmentId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.transferType === "branch" && (
            <div className="space-y-1.5">
              <label htmlFor="tr-branch" className="text-sm font-medium text-slate-700">
                Destination Branch
              </label>
              <select
                id="tr-branch"
                value={form.toBranchId}
                onChange={(e) => setForm((p) => ({ ...p, toBranchId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="tr-loc" className="text-sm font-medium text-slate-700">
              Destination Room / Location
            </label>
            <Input
              id="tr-loc"
              placeholder="e.g. Cloud Lab 302"
              value={form.toLocation}
              onChange={(e) => setForm((p) => ({ ...p, toLocation: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tr-rem" className="text-sm font-medium text-slate-700">
              Transfer Remarks
            </label>
            <Input
              id="tr-rem"
              placeholder="Reason or handover remarks"
              value={form.remarks}
              onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Requesting..." : "Submit Transfer Request"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
