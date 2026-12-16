"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarClock, CheckCircle2, Plus, RefreshCw, XCircle } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { FOLLOWUP_CHANNELS } from "@/modules/crm/constants";
import {
  cancelFollowUpAction,
  completeFollowUpAction,
  createFollowUpAction,
  rescheduleFollowUpAction,
} from "@/modules/crm/followups/actions";
import type { CounsellorFollowUpStat, FollowUpRow } from "@/modules/crm/followups/queries";

interface FollowUpsManagerProps {
  rows: FollowUpRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  bucket: "today" | "upcoming" | "overdue" | "completed" | "all";
  search: string;
  assignedToFilter: string;
  channelFilter: string;
  bucketCounts: {
    today: number;
    upcoming: number;
    overdue: number;
    completed: number;
    all: number;
  };
  counsellorStats: CounsellorFollowUpStat[];
  leadChoices: Array<{
    id: string;
    lead_code: string;
    full_name: string;
    phone: string;
    assigned_to: string | null;
  }>;
  counsellors: Array<{ id: string; full_name: string; role_name: string }>;
  canManage: boolean;
  canAssignAll: boolean;
}

export function FollowUpsManager({
  rows,
  totalCount,
  page,
  pageSize,
  bucket,
  search,
  assignedToFilter,
  channelFilter,
  bucketCounts,
  counsellorStats,
  leadChoices,
  counsellors,
  canManage,
  canAssignAll,
}: FollowUpsManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  // Create modal state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createLeadId, setCreateLeadId] = React.useState("");
  const [createCounsellorId, setCreateCounsellorId] = React.useState("");
  const [createScheduledIst, setCreateScheduledIst] = React.useState("");
  const [createReminderIst, setCreateReminderIst] = React.useState("");
  const [createChannel, setCreateChannel] = React.useState("call");
  const [createNotes, setCreateNotes] = React.useState("");
  const [createBusy, setCreateBusy] = React.useState(false);
  const [createIdemKey, setCreateIdemKey] = React.useState("");

  // Complete modal state
  const [completeTarget, setCompleteTarget] = React.useState<FollowUpRow | null>(null);
  const [completeOutcome, setCompleteOutcome] = React.useState("");
  const [completeNotes, setCompleteNotes] = React.useState("");
  const [completeBusy, setCompleteBusy] = React.useState(false);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = React.useState<FollowUpRow | null>(null);
  const [nextScheduledIst, setNextScheduledIst] = React.useState("");
  const [nextReminderIst, setNextReminderIst] = React.useState("");
  const [rescheduleNotes, setRescheduleNotes] = React.useState("");
  const [rescheduleBusy, setRescheduleBusy] = React.useState(false);
  const [rescheduleIdemKey, setRescheduleIdemKey] = React.useState("");

  // Cancel confirm state
  const [cancelTarget, setCancelTarget] = React.useState<FollowUpRow | null>(null);
  const [cancelBusy, setCancelBusy] = React.useState(false);

  const updateParams = React.useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (!v || v === "all") params.delete(k);
        else params.set(k, v);
      }
      router.push(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== search) {
        updateParams({ search: searchInput || null, page: "1" });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, search, updateParams]);

  const openCreateModal = () => {
    setCreateLeadId(leadChoices[0]?.id ?? "");
    setCreateCounsellorId("");
    setCreateScheduledIst("");
    setCreateReminderIst("");
    setCreateChannel("call");
    setCreateNotes("");
    setCreateIdemKey(crypto.randomUUID());
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateBusy(true);
    setFeedback(null);
    try {
      const res = await createFollowUpAction({
        leadId: createLeadId,
        assignedTo: createCounsellorId || null,
        scheduledAtIst: createScheduledIst,
        reminderAtIst: createReminderIst || undefined,
        channel: createChannel as "call",
        notes: createNotes || undefined,
        idempotencyKey: createIdemKey || crypto.randomUUID(),
      });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setCreateOpen(false);
      setFeedback({
        type: "ok",
        message: res.data.deduplicated
          ? "Follow-up already recorded (idempotency protected)."
          : "Follow-up scheduled in Asia/Kolkata (IST).",
      });
      router.refresh();
    } finally {
      setCreateBusy(false);
    }
  };

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTarget) return;
    setCompleteBusy(true);
    setFeedback(null);
    try {
      const res = await completeFollowUpAction({
        followUpId: completeTarget.id,
        outcome: completeOutcome,
        notes: completeNotes || undefined,
      });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setCompleteTarget(null);
      setCompleteOutcome("");
      setCompleteNotes("");
      setFeedback({ type: "ok", message: "Follow-up marked completed." });
      router.refresh();
    } finally {
      setCompleteBusy(false);
    }
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setRescheduleBusy(true);
    setFeedback(null);
    try {
      const res = await rescheduleFollowUpAction({
        followUpId: rescheduleTarget.id,
        nextScheduledAtIst: nextScheduledIst,
        nextReminderAtIst: nextReminderIst || undefined,
        notes: rescheduleNotes || undefined,
        idempotencyKey: rescheduleIdemKey || crypto.randomUUID(),
      });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setRescheduleTarget(null);
      setFeedback({ type: "ok", message: "Follow-up rescheduled." });
      router.refresh();
    } finally {
      setRescheduleBusy(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setCancelBusy(true);
    setFeedback(null);
    try {
      const res = await cancelFollowUpAction({ followUpId: cancelTarget.id });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setCancelTarget(null);
      setFeedback({ type: "ok", message: "Follow-up cancelled." });
      router.refresh();
    } finally {
      setCancelBusy(false);
    }
  };

  const columns: DataTableColumn<FollowUpRow>[] = [
    {
      key: "lead",
      header: "Lead",
      cell: (row) => (
        <div>
          <Link href={`/crm/leads/${row.lead_id}`} className="font-medium text-blue-700 hover:underline">
            {row.lead_name}
          </Link>
          <div className="font-mono text-xs text-slate-500">
            {row.lead_code} · {row.lead_phone}
          </div>
        </div>
      ),
    },
    {
      key: "scheduled_at",
      header: "Scheduled (IST)",
      cell: (row) => (
        <div className="text-xs">
          <DateTimeText value={row.scheduled_at} mode="datetime" className="font-medium text-slate-800" />
          {row.reminder_at ? (
            <div className="text-[11px] text-slate-500">
              Reminder: <DateTimeText value={row.reminder_at} mode="datetime" />
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "channel",
      header: "Channel",
      cell: (row) => <Badge variant="info" className="capitalize">{row.channel.replace("_", " ")}</Badge>,
    },
    {
      key: "counsellor",
      header: "Counsellor",
      cell: (row) => <span className="text-xs text-slate-700">{row.assigned_to_name}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge status={row.status} />
          {row.is_overdue ? <Badge variant="danger">Overdue</Badge> : null}
        </div>
      ),
    },
    {
      key: "notes",
      header: "Call Notes / Outcome",
      cell: (row) => (
        <div className="max-w-xs truncate text-xs text-slate-600">
          {row.outcome ? <strong>{row.outcome} — </strong> : null}
          {row.notes ?? "—"}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) =>
        canManage && row.status === "pending" ? (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="h-8 w-8"
              aria-label={`Complete follow-up for ${row.lead_name}`}
              onClick={() => {
                setCompleteTarget(row);
                setCompleteOutcome("");
                setCompleteNotes(row.notes ?? "");
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="h-8 w-8"
              aria-label={`Reschedule follow-up for ${row.lead_name}`}
              onClick={() => {
                setRescheduleTarget(row);
                setNextScheduledIst("");
                setNextReminderIst("");
                setRescheduleNotes(row.notes ?? "");
                setRescheduleIdemKey(crypto.randomUUID());
              }}
            >
              <RefreshCw className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="h-8 w-8"
              aria-label={`Cancel follow-up for ${row.lead_name}`}
              onClick={() => setCancelTarget(row)}
            >
              <XCircle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  const bucketTabs: Array<{ key: FollowUpsManagerProps["bucket"]; label: string; count: number }> = [
    { key: "today", label: "Today (IST)", count: bucketCounts.today },
    { key: "overdue", label: "Overdue", count: bucketCounts.overdue },
    { key: "upcoming", label: "Upcoming", count: bucketCounts.upcoming },
    { key: "completed", label: "Completed", count: bucketCounts.completed },
    { key: "all", label: "All", count: bucketCounts.all },
  ];

  return (
    <div className="space-y-6">
      {feedback ? (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={
            feedback.type === "err"
              ? "rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          }
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Follow-up schedule buckets" className="flex flex-wrap gap-1.5">
          {bucketTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={bucket === t.key}
              onClick={() => updateParams({ bucket: t.key, page: "1" })}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                bucket === t.key
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  bucket === t.key ? "bg-blue-500 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>

        {canManage ? (
          <Button type="button" onClick={openCreateModal} disabled={leadChoices.length === 0}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Schedule Follow-up
          </Button>
        ) : null}
      </div>

      <DataTable
        caption="Scheduled follow-ups and callback reminders"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search lead, phone, or notes..."
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) => updateParams({ channel: e.target.value, page: "1" })}
              className="w-36"
            >
              <option value="all">All Channels</option>
              {FOLLOWUP_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c.replace("_", " ")}
                </option>
              ))}
            </Select>
            {canAssignAll ? (
              <Select
                aria-label="Filter by counsellor"
                value={assignedToFilter}
                onChange={(e) => updateParams({ assignedTo: e.target.value, page: "1" })}
                className="w-44"
              >
                <option value="all">All Counsellors</option>
                {counsellors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>
        }
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
        emptyMessage="No follow-ups in this view."
      />

      {/* Counsellor-wise Follow-up Report */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Counsellor-wise Follow-up Report
          </CardTitle>
          <CardDescription>Live workload breakdown in Asia/Kolkata (IST)</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5">Counsellor</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Total</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Pending</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Due Today</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Overdue</th>
                <th scope="col" className="border-b border-slate-200 px-4 py-2.5 text-right">Completed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {counsellorStats.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-500">
                    No follow-up metrics yet.
                  </td>
                </tr>
              ) : (
                counsellorStats.map((stat) => (
                  <tr key={stat.counsellorId}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{stat.counsellorName}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{stat.total}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{stat.pending}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-blue-700">{stat.today}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-rose-600">{stat.overdue}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-700">{stat.completed}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Create Follow-up Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Schedule Follow-up"
        description="Times are scheduled in Asia/Kolkata (IST)."
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fu-lead">Lead</Label>
            <Select
              id="fu-lead"
              required
              value={createLeadId}
              onChange={(e) => setCreateLeadId(e.target.value)}
            >
              {leadChoices.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lead_code} — {l.full_name} ({l.phone})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="fu-sched">Schedule Date &amp; Time (IST)</Label>
              <Input
                id="fu-sched"
                type="datetime-local"
                required
                value={createScheduledIst}
                onChange={(e) => setCreateScheduledIst(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fu-rem">Callback Reminder (IST, Optional)</Label>
              <Input
                id="fu-rem"
                type="datetime-local"
                value={createReminderIst}
                onChange={(e) => setCreateReminderIst(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fu-channel">Channel</Label>
              <Select
                id="fu-channel"
                value={createChannel}
                onChange={(e) => setCreateChannel(e.target.value)}
              >
                {FOLLOWUP_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c.replace("_", " ")}
                  </option>
                ))}
              </Select>
            </div>

            {canAssignAll ? (
              <div className="space-y-1.5">
                <Label htmlFor="fu-assignee">Assign To (Optional)</Label>
                <Select
                  id="fu-assignee"
                  value={createCounsellorId}
                  onChange={(e) => setCreateCounsellorId(e.target.value)}
                >
                  <option value="">Lead&apos;s current counsellor</option>
                  {counsellors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fu-notes">Call Notes</Label>
            <Textarea
              id="fu-notes"
              placeholder="Agenda for callback, fee discussion, demo booking..."
              value={createNotes}
              onChange={(e) => setCreateNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createBusy}>
              {createBusy ? "Scheduling..." : "Schedule Follow-up"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Complete Modal */}
      <ModalDialog
        open={Boolean(completeTarget)}
        onClose={() => setCompleteTarget(null)}
        title="Complete Follow-up"
        description={
          completeTarget ? `${completeTarget.lead_code} · ${completeTarget.lead_name}` : undefined
        }
      >
        <form onSubmit={handleCompleteSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="complete-outcome">Call Outcome</Label>
            <Input
              id="complete-outcome"
              autoFocus
              required
              placeholder="e.g., Interested in Weekend Batch, Demo booked"
              value={completeOutcome}
              onChange={(e) => setCompleteOutcome(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="complete-notes">Call Notes</Label>
            <Textarea
              id="complete-notes"
              value={completeNotes}
              onChange={(e) => setCompleteNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCompleteTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={completeBusy}>
              {completeBusy ? "Saving..." : "Mark Completed"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Reschedule Modal */}
      <ModalDialog
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule Follow-up"
        description={
          rescheduleTarget
            ? `${rescheduleTarget.lead_code} · ${rescheduleTarget.lead_name} (IST)`
            : undefined
        }
      >
        <form onSubmit={handleRescheduleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="resched-dt">New Date &amp; Time (IST)</Label>
            <Input
              id="resched-dt"
              type="datetime-local"
              required
              value={nextScheduledIst}
              onChange={(e) => setNextScheduledIst(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="resched-rem">New Reminder (IST, Optional)</Label>
            <Input
              id="resched-rem"
              type="datetime-local"
              value={nextReminderIst}
              onChange={(e) => setNextReminderIst(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="resched-notes">Notes</Label>
            <Textarea
              id="resched-notes"
              value={rescheduleNotes}
              onChange={(e) => setRescheduleNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={rescheduleBusy}>
              {rescheduleBusy ? "Rescheduling..." : "Confirm Reschedule"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleCancelConfirm}
        title="Cancel Follow-up?"
        message={`Cancel the scheduled follow-up for ${cancelTarget?.lead_name} (${cancelTarget?.lead_code})?`}
        confirmLabel="Cancel Follow-up"
        destructive
        loading={cancelBusy}
      />
    </div>
  );
}
