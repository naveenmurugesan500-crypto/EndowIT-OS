"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import {
  acknowledgeAssetAssignmentAction,
  assignAssetAction,
  returnAssetAction,
} from "@/modules/assets/actions";
import type { AssetAssignmentRow } from "@/modules/assets/queries";
import type { EmployeeOption } from "@/modules/hr/employees/queries";

interface AssetAssignmentsClientProps {
  actorId: string;
  assignments: AssetAssignmentRow[];
  availableAssets: Array<{
    id: string;
    asset_code: string;
    asset_name: string;
    branch_id: string;
    condition: string;
  }>;
  employees: EmployeeOption[];
  canManage: boolean;
}

export function AssetAssignmentsClient({
  actorId,
  assignments,
  availableAssets,
  employees,
  canManage,
}: AssetAssignmentsClientProps) {
  const router = useRouter();
  const todayIst = getISTTodayISO();
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [returnTarget, setReturnTarget] = React.useState<AssetAssignmentRow | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [assignForm, setAssignForm] = React.useState({
    assetId: availableAssets[0]?.id ?? "",
    employeeId: employees[0]?.id ?? "",
    assignedDate: todayIst,
    expectedReturnDate: "",
    issuedCondition: "good" as "new" | "good" | "fair" | "needs_repair",
    accessoriesIssued: "",
    notes: "",
  });

  const [returnForm, setReturnForm] = React.useState({
    returnedDate: todayIst,
    returnedCondition: "good" as "new" | "good" | "fair" | "needs_repair" | "retired",
    returnRemarks: "",
  });

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await assignAssetAction(assignForm);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setAssignOpen(false);
    setFeedback({ type: "ok", text: "Asset assigned to employee cleanly." });
    router.refresh();
  };

  const handleAcknowledge = async (assignmentId: string) => {
    setSaving(true);
    setFeedback(null);
    const res = await acknowledgeAssetAssignmentAction(assignmentId);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "Asset receipt acknowledged." });
    router.refresh();
  };

  const handleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    setSaving(true);
    setFeedback(null);
    const res = await returnAssetAction({
      assignmentId: returnTarget.id,
      ...returnForm,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setReturnTarget(null);
    setFeedback({ type: "ok", text: "Asset returned and register availability updated." });
    router.refresh();
  };

  const columns: DataTableColumn<AssetAssignmentRow>[] = [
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
      key: "dates",
      header: "Issued / Returned",
      cell: (row) => (
        <div className="text-xs text-slate-700">
          <DateTimeText value={row.assigned_date} mode="date" />
          {row.returned_date ? (
            <p className="text-slate-500">
              Returned: <DateTimeText value={row.returned_date} mode="date" />
            </p>
          ) : row.expected_return_date ? (
            <p className="text-slate-500">
              Due: <DateTimeText value={row.expected_return_date} mode="date" />
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "ack",
      header: "Ack / Accessories",
      cell: (row) => (
        <div className="text-xs text-slate-600">
          <StatusBadge
            status={row.employee_acknowledged ? "approved" : "pending"}
            label={row.employee_acknowledged ? "Acknowledged" : "Pending Ack"}
          />
          {row.accessories_issued && <p className="mt-0.5">{row.accessories_issued}</p>}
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
        <div className="flex flex-wrap justify-end gap-1.5">
          {row.status === "active" &&
            !row.employee_acknowledged &&
            (row.employee_profile_id === actorId || canManage) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => handleAcknowledge(row.id)}
              >
                <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Acknowledge
              </Button>
            )}
          {canManage && row.status === "active" && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setReturnForm({
                  returnedDate: todayIst,
                  returnedCondition: "good",
                  returnRemarks: "",
                });
                setReturnTarget(row);
              }}
            >
              <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Return
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Asset Assignments"
        description="Issue available equipment to active employees, track accessories & acknowledgements, and record returns."
        actions={
          canManage ? (
            <Button
              type="button"
              disabled={availableAssets.length === 0 || employees.length === 0}
              onClick={() => {
                setAssignForm({
                  assetId: availableAssets[0]?.id ?? "",
                  employeeId: employees[0]?.id ?? "",
                  assignedDate: todayIst,
                  expectedReturnDate: "",
                  issuedCondition: "good",
                  accessoriesIssued: "",
                  notes: "",
                });
                setAssignOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Assign Asset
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
        caption="Employee equipment assignments"
        columns={columns}
        rows={assignments}
        rowKey={(r) => r.id}
        emptyMessage="No asset assignments recorded yet."
      />

      <ModalDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Equipment to Employee"
        description="Enforces single active custody per tracked asset; retired or under-maintenance assets are blocked."
      >
        <form onSubmit={handleAssign} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="asgn-asset" className="text-sm font-medium text-slate-700">
              Available Asset
            </label>
            <select
              id="asgn-asset"
              required
              value={assignForm.assetId}
              onChange={(e) => setAssignForm((p) => ({ ...p, assetId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {availableAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.asset_code} — {a.asset_name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="asgn-emp" className="text-sm font-medium text-slate-700">
              Employee
            </label>
            <select
              id="asgn-emp"
              required
              value={assignForm.employeeId}
              onChange={(e) => setAssignForm((p) => ({ ...p, employeeId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.employee_code})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="asgn-date" className="text-sm font-medium text-slate-700">
                Issue Date (IST)
              </label>
              <Input
                id="asgn-date"
                type="date"
                required
                value={assignForm.assignedDate}
                onChange={(e) => setAssignForm((p) => ({ ...p, assignedDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="asgn-exp" className="text-sm font-medium text-slate-700">
                Expected Return (Optional)
              </label>
              <Input
                id="asgn-exp"
                type="date"
                value={assignForm.expectedReturnDate}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, expectedReturnDate: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="asgn-cond" className="text-sm font-medium text-slate-700">
                Issuing Condition
              </label>
              <select
                id="asgn-cond"
                value={assignForm.issuedCondition}
                onChange={(e) =>
                  setAssignForm((p) => ({
                    ...p,
                    issuedCondition: e.target.value as "new" | "good" | "fair" | "needs_repair",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="new">New</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="asgn-acc" className="text-sm font-medium text-slate-700">
                Accessories Issued
              </label>
              <Input
                id="asgn-acc"
                placeholder="Charger, Carry bag, Mouse"
                value={assignForm.accessoriesIssued}
                onChange={(e) =>
                  setAssignForm((p) => ({ ...p, accessoriesIssued: e.target.value }))
                }
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Assigning..." : "Confirm Assignment"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={returnTarget ? `Return Asset — ${returnTarget.asset_code}` : "Return Asset"}
        description="Marks asset Available (or under Maintenance if returned needing repair)."
      >
        <form onSubmit={handleReturn} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="ret-date" className="text-sm font-medium text-slate-700">
                Return Date (IST)
              </label>
              <Input
                id="ret-date"
                type="date"
                required
                value={returnForm.returnedDate}
                onChange={(e) => setReturnForm((p) => ({ ...p, returnedDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ret-cond" className="text-sm font-medium text-slate-700">
                Returned Condition
              </label>
              <select
                id="ret-cond"
                value={returnForm.returnedCondition}
                onChange={(e) =>
                  setReturnForm((p) => ({
                    ...p,
                    returnedCondition: e.target.value as
                      | "new"
                      | "good"
                      | "fair"
                      | "needs_repair"
                      | "retired",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="good">Good (Restore Available)</option>
                <option value="fair">Fair (Restore Available)</option>
                <option value="needs_repair">Needs Repair (Send to Maintenance)</option>
                <option value="retired">Damaged / Retired</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ret-rem" className="text-sm font-medium text-slate-700">
              Return Remarks
            </label>
            <Input
              id="ret-rem"
              placeholder="Accessories checked & physical condition notes"
              value={returnForm.returnRemarks}
              onChange={(e) => setReturnForm((p) => ({ ...p, returnRemarks: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setReturnTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Processing..." : "Confirm Return"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
