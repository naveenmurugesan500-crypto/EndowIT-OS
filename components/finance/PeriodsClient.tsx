"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Lock, LockOpen, Plus } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import {
  createFinancialPeriodAction,
  updateFinancialPeriodStatusAction,
} from "@/modules/finance/accounts/actions";
import type { FinancialPeriodRecord } from "@/modules/finance/accounts/queries";

interface PeriodsClientProps {
  periods: FinancialPeriodRecord[];
  canManage: boolean;
}

export function PeriodsClient({ periods, canManage }: PeriodsClientProps) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [code, setCode] = React.useState("FY2027-28");
  const [name, setName] = React.useState("FY 2027-28 (Apr 2027 - Mar 2028)");
  const [startDate, setStartDate] = React.useState("2027-04-01");
  const [endDate, setEndDate] = React.useState("2028-03-31");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );
  const [confirmTarget, setConfirmTarget] = React.useState<{
    period: FinancialPeriodRecord;
    nextStatus: "open" | "closed" | "locked";
  } | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await createFinancialPeriodAction({ code, name, startDate, endDate, notes });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setCreateOpen(false);
    setFeedback({ type: "ok", message: `Financial period ${code} added.` });
    router.refresh();
  };

  const handleStatusChange = async () => {
    if (!confirmTarget) return;
    setSaving(true);
    const res = await updateFinancialPeriodStatusAction({
      periodId: confirmTarget.period.id,
      status: confirmTarget.nextStatus,
    });
    setSaving(false);
    setConfirmTarget(null);

    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }

    setFeedback({
      type: "ok",
      message: `Period ${confirmTarget.period.code} updated to ${confirmTarget.nextStatus}.`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<FinancialPeriodRecord>[] = [
    {
      key: "code",
      header: "Period Code",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">{row.code}</span>
          <div className="text-sm font-medium text-slate-800">{row.name}</div>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Date Range (IST)",
      cell: (row) => (
        <span className="text-xs text-slate-700">
          <DateTimeText value={row.start_date} mode="date" /> —{" "}
          <DateTimeText value={row.end_date} mode="date" />
        </span>
      ),
    },
    {
      key: "status",
      header: "Posting State",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "closedAt",
      header: "Closed / Locked At",
      cell: (row) =>
        row.closed_at ? (
          <DateTimeText value={row.closed_at} mode="datetime" className="text-xs text-slate-500" />
        ) : (
          <span className="text-xs text-slate-400">Active</span>
        ),
    },
    {
      key: "actions",
      header: "Controls",
      align: "right",
      cell: (row) => {
        if (!canManage || row.status === "locked") {
          return row.status === "locked" ? (
            <span className="text-xs font-medium text-slate-500">Permanently Sealed</span>
          ) : null;
        }
        return (
          <div className="flex items-center justify-end gap-1.5">
            {row.status === "open" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmTarget({ period: row, nextStatus: "closed" })}
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Close Period
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmTarget({ period: row, nextStatus: "open" })}
                >
                  <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Reopen
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => setConfirmTarget({ period: row, nextStatus: "locked" })}
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Hard Lock
                </Button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Periods & Cut-off Control"
        description="Enforce non-overlapping Indian fiscal periods. Closed or locked periods block all new ledger postings at the database trigger level."
        actions={
          <>
            <Link
              href="/finance/accounts"
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Chart of Accounts
            </Link>
            {canManage ? (
              <Button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Financial Period
              </Button>
            ) : null}
          </>
        }
      />

      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      <DataTable
        caption="EndowIT Financial Periods"
        columns={columns}
        rows={periods}
        rowKey={(r) => r.id}
        emptyMessage="No financial periods configured."
      />

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Financial Period"
        description="Add a non-overlapping fiscal year or month period for ledger posting."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            >
              {formError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="fp-code">Period Code *</Label>
              <Input
                id="fp-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="fp-name">Period Name *</Label>
              <Input
                id="fp-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="fp-start">Start Date *</Label>
              <Input
                id="fp-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="fp-end">End Date *</Label>
              <Input
                id="fp-end"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="fp-notes">Notes</Label>
            <Textarea
              id="fp-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Create Period"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleStatusChange}
        loading={saving}
        destructive={confirmTarget?.nextStatus === "locked"}
        title={
          confirmTarget?.nextStatus === "locked"
            ? `Permanently Lock ${confirmTarget?.period.code}?`
            : confirmTarget?.nextStatus === "closed"
              ? `Close ${confirmTarget?.period.code}?`
              : `Reopen ${confirmTarget?.period.code}?`
        }
        message={
          confirmTarget?.nextStatus === "locked"
            ? "Hard-locking a period cannot be undone. No journals, invoices, or expenses dated inside this range can ever be posted again."
            : confirmTarget?.nextStatus === "closed"
              ? "Closing this period blocks new ledger postings dated within its range until reopened."
              : "Reopening allows authorized finance users to post adjustments or reversals dated inside this period."
        }
        confirmLabel={
          confirmTarget?.nextStatus === "locked"
            ? "Lock Permanently"
            : confirmTarget?.nextStatus === "closed"
              ? "Close Period"
              : "Reopen Period"
        }
      />
    </div>
  );
}
