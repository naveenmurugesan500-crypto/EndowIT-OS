"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import { createHolidayAction, saveWorkShiftAction } from "@/modules/hr/employees/actions";
import type { HolidayRow, WorkShiftRow } from "@/modules/hr/employees/queries";
import type { BranchOption } from "@/modules/academics/branches/queries";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface ShiftsClientProps {
  shifts: WorkShiftRow[];
  holidays: HolidayRow[];
  branches: BranchOption[];
  canManageOrg: boolean;
}

export function ShiftsClient({
  shifts,
  holidays,
  branches,
  canManageOrg,
}: ShiftsClientProps) {
  const router = useRouter();
  const [shiftOpen, setShiftOpen] = React.useState(false);
  const [holidayOpen, setHolidayOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [shiftForm, setShiftForm] = React.useState({
    code: "",
    name: "",
    startTime: "09:30",
    endTime: "18:30",
    breakMinutes: 60,
    graceLateMinutes: 15,
    earlyExitGraceMinutes: 15,
    weeklyOffDays: [0] as number[],
  });

  const [holidayForm, setHolidayForm] = React.useState({
    branchId: "",
    holidayDate: getISTTodayISO(),
    name: "",
    isOptional: false,
  });

  const toggleOffDay = (dayIdx: number) => {
    setShiftForm((prev) => {
      const exists = prev.weeklyOffDays.includes(dayIdx);
      const next = exists
        ? prev.weeklyOffDays.filter((d) => d !== dayIdx)
        : [...prev.weeklyOffDays, dayIdx].sort();
      return { ...prev, weeklyOffDays: next.length > 0 ? next : [dayIdx] };
    });
  };

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveWorkShiftAction({ ...shiftForm, isActive: true });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setShiftOpen(false);
    setShiftForm({
      code: "",
      name: "",
      startTime: "09:30",
      endTime: "18:30",
      breakMinutes: 60,
      graceLateMinutes: 15,
      earlyExitGraceMinutes: 15,
      weeklyOffDays: [0],
    });
    setFeedback({ type: "ok", text: "Work shift created successfully." });
    router.refresh();
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await createHolidayAction({
      branchId: holidayForm.branchId || null,
      holidayDate: holidayForm.holidayDate,
      name: holidayForm.name,
      isOptional: holidayForm.isOptional,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setHolidayOpen(false);
    setHolidayForm({
      branchId: "",
      holidayDate: getISTTodayISO(),
      name: "",
      isOptional: false,
    });
    setFeedback({ type: "ok", text: "Holiday added to calendar." });
    router.refresh();
  };

  const shiftColumns: DataTableColumn<WorkShiftRow>[] = [
    {
      key: "code",
      header: "Code",
      cell: (row) => <span className="font-mono text-xs font-medium text-slate-700">{row.code}</span>,
    },
    {
      key: "name",
      header: "Shift Schedule",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">
            {row.start_time.slice(0, 5)} – {row.end_time.slice(0, 5)} IST · Break {row.break_minutes}m · Grace {row.grace_late_minutes}m
          </p>
        </div>
      ),
    },
    {
      key: "offs",
      header: "Weekly Offs",
      cell: (row) => (
        <span className="text-xs text-slate-700">
          {row.weekly_off_days.map((d) => WEEKDAYS[d] ?? d).join(", ")}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.is_active ? "active" : "inactive"} />,
    },
  ];

  const holidayColumns: DataTableColumn<HolidayRow>[] = [
    {
      key: "date",
      header: "Date (IST)",
      cell: (row) => <DateTimeText value={row.holiday_date} mode="date" />,
    },
    {
      key: "name",
      header: "Holiday",
      cell: (row) => <span className="font-medium text-slate-900">{row.name}</span>,
    },
    {
      key: "branch",
      header: "Scope",
      cell: (row) => <span className="text-xs text-slate-600">{row.branch_name ?? "All Branches"}</span>,
    },
    {
      key: "type",
      header: "Type",
      cell: (row) => (
        <StatusBadge status={row.is_optional ? "pending" : "approved"} label={row.is_optional ? "Optional" : "Mandatory"} />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shifts & Holiday Calendar"
        description="Manage work shifts, late/early grace rules, weekly offs, and branch holiday calendars."
        actions={
          canManageOrg ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setHolidayOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Add Holiday
              </Button>
              <Button type="button" onClick={() => setShiftOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                New Shift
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

      <div className="grid gap-6 lg:grid-cols-2">
        <DataTable
          caption="Work shifts and weekly off policies"
          columns={shiftColumns}
          rows={shifts}
          rowKey={(r) => r.id}
        />
        <DataTable
          caption="Declared academy holidays"
          columns={holidayColumns}
          rows={holidays}
          rowKey={(r) => r.id}
          emptyMessage="No holidays declared yet."
        />
      </div>

      <ModalDialog
        open={shiftOpen}
        onClose={() => setShiftOpen(false)}
        title="Create Work Shift"
        description="Configure shift timings in Asia/Kolkata (IST) and weekly off days."
      >
        <form onSubmit={handleSaveShift} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="shift-code" className="text-sm font-medium text-slate-700">
                Shift Code
              </label>
              <Input
                id="shift-code"
                required
                placeholder="e.g. EVE"
                value={shiftForm.code}
                onChange={(e) => setShiftForm((p) => ({ ...p, code: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="shift-name" className="text-sm font-medium text-slate-700">
                Shift Name
              </label>
              <Input
                id="shift-name"
                required
                placeholder="e.g. Evening Batch Shift"
                value={shiftForm.name}
                onChange={(e) => setShiftForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="shift-start" className="text-sm font-medium text-slate-700">
                Start Time (IST)
              </label>
              <Input
                id="shift-start"
                type="time"
                required
                value={shiftForm.startTime}
                onChange={(e) => setShiftForm((p) => ({ ...p, startTime: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="shift-end" className="text-sm font-medium text-slate-700">
                End Time (IST)
              </label>
              <Input
                id="shift-end"
                type="time"
                required
                value={shiftForm.endTime}
                onChange={(e) => setShiftForm((p) => ({ ...p, endTime: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="shift-break" className="text-sm font-medium text-slate-700">
                Break (mins)
              </label>
              <Input
                id="shift-break"
                type="number"
                min={0}
                max={180}
                value={shiftForm.breakMinutes}
                onChange={(e) => setShiftForm((p) => ({ ...p, breakMinutes: Number(e.target.value) }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="shift-late" className="text-sm font-medium text-slate-700">
                Late Grace (m)
              </label>
              <Input
                id="shift-late"
                type="number"
                min={0}
                max={120}
                value={shiftForm.graceLateMinutes}
                onChange={(e) => setShiftForm((p) => ({ ...p, graceLateMinutes: Number(e.target.value) }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="shift-early" className="text-sm font-medium text-slate-700">
                Early Grace (m)
              </label>
              <Input
                id="shift-early"
                type="number"
                min={0}
                max={120}
                value={shiftForm.earlyExitGraceMinutes}
                onChange={(e) => setShiftForm((p) => ({ ...p, earlyExitGraceMinutes: Number(e.target.value) }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Weekly Off Days</span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day, idx) => {
                const selected = shiftForm.weeklyOffDays.includes(idx);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleOffDay(idx)}
                    aria-pressed={selected}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                      selected
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShiftOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Shift"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={holidayOpen}
        onClose={() => setHolidayOpen(false)}
        title="Add Public / Branch Holiday"
        description="Approved leaves spanning holidays will skip deducting attendance on these dates."
      >
        <form onSubmit={handleSaveHoliday} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="hol-branch" className="text-sm font-medium text-slate-700">
              Branch Scope
            </label>
            <select
              id="hol-branch"
              value={holidayForm.branchId}
              onChange={(e) => setHolidayForm((p) => ({ ...p, branchId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm shadow-xs"
            >
              <option value="">All Branches (Academy-Wide)</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="hol-date" className="text-sm font-medium text-slate-700">
              Holiday Date (IST)
            </label>
            <Input
              id="hol-date"
              type="date"
              required
              value={holidayForm.holidayDate}
              onChange={(e) => setHolidayForm((p) => ({ ...p, holidayDate: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="hol-name" className="text-sm font-medium text-slate-700">
              Holiday Name
            </label>
            <Input
              id="hol-name"
              required
              placeholder="e.g. Republic Day"
              value={holidayForm.name}
              onChange={(e) => setHolidayForm((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              id="hol-optional"
              type="checkbox"
              checked={holidayForm.isOptional}
              onChange={(e) => setHolidayForm((p) => ({ ...p, isOptional: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300"
            />
            <label htmlFor="hol-optional" className="text-sm text-slate-700">
              Optional / Restricted Holiday
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setHolidayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Add Holiday"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
