"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckSquare, Clock, LogIn, LogOut, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import {
  bulkMarkStaffAttendanceAction,
  clockStaffAttendanceAction,
  markStaffAttendanceAction,
} from "@/modules/hr/attendance/actions";
import type {
  AttendanceLogRow,
  MonthlyAttendanceSummaryRow,
} from "@/modules/hr/attendance/queries";
import type { EmployeeOption } from "@/modules/hr/employees/queries";
import type { BranchOption } from "@/modules/academics/branches/queries";

interface AttendanceClientProps {
  targetDate: string;
  targetMonth: string;
  branches: BranchOption[];
  employees: EmployeeOption[];
  myEmployee: { id: string; employee_code: string; full_name: string } | null;
  myTodayLog: AttendanceLogRow | null;
  logs: AttendanceLogRow[];
  monthlySummary: MonthlyAttendanceSummaryRow[];
  canManage: boolean;
  canSelfClock: boolean;
  canExport: boolean;
}

export function AttendanceClient({
  targetDate,
  targetMonth,
  branches,
  employees,
  myEmployee,
  myTodayLog,
  logs,
  monthlySummary,
  canManage,
  canSelfClock,
  canExport,
}: AttendanceClientProps) {
  const router = useRouter();
  const [dateFilter, setDateFilter] = React.useState(targetDate);
  const [monthFilter, setMonthFilter] = React.useState(targetMonth);
  const [markOpen, setMarkOpen] = React.useState(false);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [markForm, setMarkForm] = React.useState({
    employeeId: employees[0]?.id ?? "",
    attendanceDate: targetDate,
    status: "present" as "present" | "absent" | "half_day" | "on_leave" | "holiday",
    checkInTime: "09:30",
    checkOutTime: "18:30",
    overtimeMinutes: 0,
    notes: "",
  });

  const [bulkBranchId, setBulkBranchId] = React.useState(branches[0]?.id ?? "");
  const [bulkStatuses, setBulkStatuses] = React.useState<
    Record<string, "present" | "absent" | "half_day" | "on_leave" | "holiday">
  >(() => Object.fromEntries(employees.map((e) => [e.id, "present"])));

  const handleClock = async (mode: "check_in" | "check_out") => {
    if (!myEmployee) return;
    setSaving(true);
    setFeedback(null);
    const res = await clockStaffAttendanceAction({
      employeeId: myEmployee.id,
      attendanceDate: targetDate,
      mode,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: "ok",
      text: mode === "check_in" ? "Checked in successfully (IST)." : "Checked out successfully (IST).",
    });
    router.refresh();
  };

  const handleMarkSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await markStaffAttendanceAction(markForm);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setMarkOpen(false);
    setFeedback({ type: "ok", text: "Staff attendance updated." });
    router.refresh();
  };

  const handleBulkSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const branchEmps = employees.filter((emp) => !bulkBranchId || emp.branch_id === bulkBranchId);
    if (branchEmps.length === 0) {
      setFeedback({ type: "err", text: "No active employees in selected branch." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    const res = await bulkMarkStaffAttendanceAction({
      branchId: bulkBranchId,
      attendanceDate: dateFilter,
      entries: branchEmps.map((emp) => ({
        employeeId: emp.id,
        status: bulkStatuses[emp.id] ?? "present",
        overtimeMinutes: 0,
      })),
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setBulkOpen(false);
    setFeedback({ type: "ok", text: `Saved bulk attendance for ${res.data.count} staff members.` });
    router.refresh();
  };

  const applyFilters = (nextDate: string, nextMonth: string) => {
    setDateFilter(nextDate);
    setMonthFilter(nextMonth);
    router.push(`/hr/attendance?date=${encodeURIComponent(nextDate)}&month=${encodeURIComponent(nextMonth)}`);
  };

  const logColumns: DataTableColumn<AttendanceLogRow>[] = [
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
      key: "check_in",
      header: "Check-in (IST)",
      cell: (row) =>
        row.check_in ? <DateTimeText value={row.check_in} mode="datetime" /> : <span className="text-slate-400">—</span>,
    },
    {
      key: "check_out",
      header: "Check-out (IST)",
      cell: (row) =>
        row.check_out ? <DateTimeText value={row.check_out} mode="datetime" /> : <span className="text-slate-400">—</span>,
    },
    {
      key: "metrics",
      header: "Work / Late / OT",
      cell: (row) => (
        <span className="text-xs text-slate-700">
          {(row.working_minutes / 60).toFixed(1)}h · Late {row.late_minutes}m · OT {row.overtime_minutes}m
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
  ];

  const summaryColumns: DataTableColumn<MonthlyAttendanceSummaryRow>[] = [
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
      key: "present",
      header: "Present / Half",
      align: "right",
      cell: (row) => `${row.present_days} / ${row.half_days}`,
    },
    {
      key: "absent",
      header: "Absent / Leave",
      align: "right",
      cell: (row) => `${row.absent_days} / ${row.leave_days}`,
    },
    {
      key: "late",
      header: "Late Days",
      align: "right",
      cell: (row) => String(row.late_days),
    },
    {
      key: "hours",
      header: "Hours (OT)",
      align: "right",
      cell: (row) =>
        `${(row.total_working_minutes / 60).toFixed(1)}h (${(row.total_overtime_minutes / 60).toFixed(1)}h OT)`,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff Attendance & Time Tracking"
        description="IST clock-in/clock-out, late/early-exit calculation, overtime hours, and monthly attendance registers."
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setBulkOpen(true)}>
                <CheckSquare className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Bulk Mark Branch
              </Button>
              <Button type="button" onClick={() => setMarkOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Mark / Adjust Attendance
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

      {canSelfClock && myEmployee && (
        <Card className="border-slate-200 bg-slate-50">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-slate-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Self Attendance — {myEmployee.full_name} ({myEmployee.employee_code})
                </p>
                <p className="text-xs text-slate-600">
                  {myTodayLog?.check_in
                    ? `Checked in at ${new Date(myTodayLog.check_in).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}${
                        myTodayLog.check_out
                          ? ` · Checked out (${(myTodayLog.working_minutes / 60).toFixed(1)}h worked)`
                          : " · Active shift in progress"
                      }`
                    : `Not checked in yet for ${targetDate}`}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                disabled={saving || Boolean(myTodayLog?.check_in)}
                onClick={() => handleClock("check_in")}
              >
                <LogIn className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Clock In
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving || !myTodayLog?.check_in || Boolean(myTodayLog?.check_out)}
                onClick={() => handleClock("check_out")}
              >
                <LogOut className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Clock Out
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="space-y-1">
          <label htmlFor="att-date" className="text-xs font-medium text-slate-600">
            Daily Register Date (IST)
          </label>
          <Input
            id="att-date"
            type="date"
            value={dateFilter}
            onChange={(e) => applyFilters(e.target.value, monthFilter)}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="att-month" className="text-xs font-medium text-slate-600">
            Monthly Summary Period
          </label>
          <Input
            id="att-month"
            type="month"
            value={monthFilter}
            onChange={(e) => applyFilters(dateFilter, e.target.value)}
          />
        </div>
      </div>

      <DataTable
        caption={`Daily attendance log (${targetDate})`}
        columns={logColumns}
        rows={logs}
        rowKey={(r) => r.id}
        onExportCsv={
          canExport
            ? () => triggerDownload(`/api/exports/staff_attendance?format=csv&monthYear=${monthFilter}`)
            : undefined
        }
        onExportXlsx={
          canExport
            ? () => triggerDownload(`/api/exports/staff_attendance?format=xlsx&monthYear=${monthFilter}`)
            : undefined
        }
        emptyMessage="No attendance records logged for this date."
      />

      <DataTable
        caption={`Monthly attendance report (${targetMonth})`}
        columns={summaryColumns}
        rows={monthlySummary}
        rowKey={(r) => `${r.employee_id}-${r.month_year}`}
        emptyMessage="No monthly attendance summary available for this period."
      />

      <ModalDialog
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        title="Mark / Adjust Staff Attendance"
        description="Update daily status, IST check-in/out times, and overtime minutes."
      >
        <form onSubmit={handleMarkSingle} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="mark-emp" className="text-sm font-medium text-slate-700">
              Employee
            </label>
            <select
              id="mark-emp"
              required
              value={markForm.employeeId}
              onChange={(e) => setMarkForm((p) => ({ ...p, employeeId: e.target.value }))}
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
              <label htmlFor="mark-date" className="text-sm font-medium text-slate-700">
                Date (IST)
              </label>
              <Input
                id="mark-date"
                type="date"
                required
                value={markForm.attendanceDate}
                onChange={(e) => setMarkForm((p) => ({ ...p, attendanceDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="mark-status" className="text-sm font-medium text-slate-700">
                Status
              </label>
              <select
                id="mark-status"
                value={markForm.status}
                onChange={(e) =>
                  setMarkForm((p) => ({
                    ...p,
                    status: e.target.value as "present" | "absent" | "half_day" | "on_leave" | "holiday",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="present">Present</option>
                <option value="half_day">Half Day (0.5 LOP)</option>
                <option value="absent">Absent (1.0 LOP)</option>
                <option value="on_leave">On Leave</option>
                <option value="holiday">Holiday</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="mark-in" className="text-sm font-medium text-slate-700">
                In (IST)
              </label>
              <Input
                id="mark-in"
                type="time"
                value={markForm.checkInTime}
                onChange={(e) => setMarkForm((p) => ({ ...p, checkInTime: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="mark-out" className="text-sm font-medium text-slate-700">
                Out (IST)
              </label>
              <Input
                id="mark-out"
                type="time"
                value={markForm.checkOutTime}
                onChange={(e) => setMarkForm((p) => ({ ...p, checkOutTime: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="mark-ot" className="text-sm font-medium text-slate-700">
                Overtime (mins)
              </label>
              <Input
                id="mark-ot"
                type="number"
                min={0}
                max={720}
                value={markForm.overtimeMinutes}
                onChange={(e) => setMarkForm((p) => ({ ...p, overtimeMinutes: Number(e.target.value) }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="mark-notes" className="text-sm font-medium text-slate-700">
              Notes
            </label>
            <Input
              id="mark-notes"
              placeholder="Optional attendance adjustment note"
              value={markForm.notes}
              onChange={(e) => setMarkForm((p) => ({ ...p, notes: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setMarkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Attendance"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title={`Bulk Branch Attendance (${dateFilter})`}
        description="Mark daily attendance across active branch staff."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleBulkSave} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="bulk-branch" className="text-sm font-medium text-slate-700">
              Branch
            </label>
            <select
              id="bulk-branch"
              value={bulkBranchId}
              onChange={(e) => setBulkBranchId(e.target.value)}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {employees
              .filter((e) => !bulkBranchId || e.branch_id === bulkBranchId)
              .map((emp) => (
                <div key={emp.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>
                    {emp.full_name} <span className="font-mono text-xs text-slate-500">({emp.employee_code})</span>
                  </span>
                  <select
                    aria-label={`Attendance status for ${emp.full_name}`}
                    value={bulkStatuses[emp.id] ?? "present"}
                    onChange={(e) =>
                      setBulkStatuses((prev) => ({
                        ...prev,
                        [emp.id]: e.target.value as "present" | "absent" | "half_day" | "on_leave" | "holiday",
                      }))
                    }
                    className="h-8 rounded border border-slate-200 bg-white px-2 text-xs"
                  >
                    <option value="present">Present</option>
                    <option value="half_day">Half Day</option>
                    <option value="absent">Absent</option>
                    <option value="holiday">Holiday</option>
                  </select>
                </div>
              ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Submit Bulk Attendance"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
