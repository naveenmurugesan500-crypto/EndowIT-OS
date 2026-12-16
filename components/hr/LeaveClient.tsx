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
  applyLeaveAction,
  cancelOwnLeaveAction,
  reviewLeaveRequestAction,
} from "@/modules/hr/attendance/actions";
import type { LeaveBalanceViewRow, LeaveRequestRow } from "@/modules/hr/attendance/queries";
import type { EmployeeOption } from "@/modules/hr/employees/queries";

interface LeaveClientProps {
  employees: EmployeeOption[];
  myEmployee: { id: string; employee_code: string; full_name: string } | null;
  leaveTypes: Array<{ id: string; code: string; name: string; annual_quota_days: number; is_paid: boolean }>;
  requests: LeaveRequestRow[];
  balances: LeaveBalanceViewRow[];
  canApprove: boolean;
  canApply: boolean;
}

export function LeaveClient({
  employees,
  myEmployee,
  leaveTypes,
  requests,
  balances,
  canApprove,
  canApply,
}: LeaveClientProps) {
  const router = useRouter();
  const [applyOpen, setApplyOpen] = React.useState(false);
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
    leaveTypeId: leaveTypes[0]?.id ?? "",
    startDate: getISTTodayISO(),
    endDate: getISTTodayISO(),
    reason: "",
  });

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await applyLeaveAction(form);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setApplyOpen(false);
    setForm((p) => ({ ...p, reason: "" }));
    setFeedback({
      type: "ok",
      text: `Submitted leave application for ${res.data.daysCount} working day(s).`,
    });
    router.refresh();
  };

  const handleReview = async (leaveRequestId: string, decision: "approved" | "rejected") => {
    setSaving(true);
    setFeedback(null);
    const res = await reviewLeaveRequestAction({ leaveRequestId, decision });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: "ok",
      text: `Leave request ${decision}. ${decision === "approved" ? "Attendance calendar updated." : ""}`,
    });
    router.refresh();
  };

  const handleCancel = async (leaveRequestId: string) => {
    setSaving(true);
    setFeedback(null);
    const res = await cancelOwnLeaveAction(leaveRequestId);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "Leave request cancelled." });
    router.refresh();
  };

  const reqColumns: DataTableColumn<LeaveRequestRow>[] = [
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
      key: "type",
      header: "Leave Type",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-800">{row.leave_type_name}</p>
          <p className="text-xs text-slate-500">{row.is_paid ? "Paid" : "Unpaid (LOP)"}</p>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Dates (IST)",
      cell: (row) => (
        <div className="text-xs text-slate-700">
          <DateTimeText value={row.start_date} mode="date" /> → <DateTimeText value={row.end_date} mode="date" />
          <p className="font-semibold text-slate-900">{row.days_count} day(s)</p>
        </div>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      cell: (row) => <span className="text-xs text-slate-600">{row.reason}</span>,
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
        <div className="flex justify-end gap-1.5">
          {canApprove && row.status === "pending" && (
            <>
              <Button
                type="button"
                size="sm"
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
          {row.status === "pending" && myEmployee?.id === row.employee_id && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => handleCancel(row.id)}
            >
              Cancel
            </Button>
          )}
        </div>
      ),
    },
  ];

  const balColumns: DataTableColumn<LeaveBalanceViewRow>[] = [
    {
      key: "emp",
      header: "Employee",
      cell: (row) => (
        <span>
          {row.employee_name} <span className="font-mono text-xs text-slate-500">({row.employee_code})</span>
        </span>
      ),
    },
    {
      key: "type",
      header: "Leave Category",
      cell: (row) => (
        <span>
          {row.leave_type_name}{" "}
          <span className="text-xs text-slate-500">({row.is_paid ? "Paid" : "Unpaid"})</span>
        </span>
      ),
    },
    {
      key: "alloc",
      header: "Allocated",
      align: "right",
      cell: (row) => `${row.allocated_days}d`,
    },
    {
      key: "used",
      header: "Used",
      align: "right",
      cell: (row) => `${row.used_days}d`,
    },
    {
      key: "rem",
      header: "Remaining",
      align: "right",
      cell: (row) => <span className="font-semibold text-slate-900">{row.remaining_days}d</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave Management"
        description="Apply for paid or LOP leaves, prevent overlapping requests, validate annual balances, and sync approved dates to attendance."
        actions={
          canApply && selectableEmployees.length > 0 ? (
            <Button type="button" onClick={() => setApplyOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Apply Leave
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
        caption="Staff leave applications"
        columns={reqColumns}
        rows={requests}
        rowKey={(r) => r.id}
        emptyMessage="No leave requests submitted yet."
      />

      <DataTable
        caption="Annual leave balances"
        columns={balColumns}
        rows={balances}
        rowKey={(r) => r.id}
        emptyMessage="No annual leave balances provisioned yet."
      />

      <ModalDialog
        open={applyOpen}
        onClose={() => setApplyOpen(false)}
        title="Submit Leave Application"
        description="Working days automatically exclude weekly offs and declared holidays."
      >
        <form onSubmit={handleApply} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="leave-emp" className="text-sm font-medium text-slate-700">
              Employee
            </label>
            <select
              id="leave-emp"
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
          <div className="space-y-1.5">
            <label htmlFor="leave-type" className="text-sm font-medium text-slate-700">
              Leave Type
            </label>
            <select
              id="leave-type"
              required
              value={form.leaveTypeId}
              onChange={(e) => setForm((p) => ({ ...p, leaveTypeId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.name} ({lt.is_paid ? "Paid" : "Unpaid LOP"})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="leave-start" className="text-sm font-medium text-slate-700">
                Start Date (IST)
              </label>
              <Input
                id="leave-start"
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="leave-end" className="text-sm font-medium text-slate-700">
                End Date (IST)
              </label>
              <Input
                id="leave-end"
                type="date"
                required
                value={form.endDate}
                onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="leave-reason" className="text-sm font-medium text-slate-700">
              Reason
            </label>
            <Input
              id="leave-reason"
              required
              placeholder="Explain leave requirement"
              value={form.reason}
              onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setApplyOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Submitting..." : "Submit Leave"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
