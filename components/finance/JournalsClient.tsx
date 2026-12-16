"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpen, Eye, Plus, RotateCcw, Trash2 } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BranchOption } from "@/modules/academics/branches/queries";
import {
  postManualJournalAction,
  reverseJournalEntryAction,
} from "@/modules/finance/journals/actions";
import type { JournalEntryRecord } from "@/modules/finance/journals/queries";
import { validateJournalLinesBalanced } from "@/modules/finance/utils";

interface AccountOption {
  id: string;
  code: string;
  name: string;
  account_type: string;
}

interface DraftLine {
  key: string;
  accountId: string;
  debitInr: string;
  creditInr: string;
  description: string;
}

interface JournalsClientProps {
  rows: JournalEntryRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  branches: BranchOption[];
  accounts: AccountOption[];
  canPost: boolean;
  canReverse: boolean;
  canExport: boolean;
}

export function JournalsClient({
  rows,
  totalCount,
  page,
  pageSize,
  branches,
  accounts,
  canPost,
  canReverse,
}: JournalsClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [search, setSearch] = React.useState(searchParams.get("q") ?? "");
  const [branchFilter, setBranchFilter] = React.useState(searchParams.get("branchId") ?? "");
  const [sourceFilter, setSourceFilter] = React.useState(searchParams.get("sourceType") ?? "");

  const [postOpen, setPostOpen] = React.useState(false);
  const [branchId, setBranchId] = React.useState(branches[0]?.id ?? "");
  const [entryDate, setEntryDate] = React.useState(getISTTodayISO());
  const [sourceType, setSourceType] = React.useState<"manual" | "opening_balance">("manual");
  const [referenceNo, setReferenceNo] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [lines, setLines] = React.useState<DraftLine[]>([
    { key: "l1", accountId: "", debitInr: "", creditInr: "", description: "" },
    { key: "l2", accountId: "", debitInr: "", creditInr: "", description: "" },
  ]);

  const [detailEntry, setDetailEntry] = React.useState<JournalEntryRecord | null>(null);
  const [reverseTarget, setReverseTarget] = React.useState<JournalEntryRecord | null>(null);
  const [reversalDate, setReversalDate] = React.useState(getISTTodayISO());
  const [reversalReason, setReversalReason] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const balancePreview = React.useMemo(() => {
    return validateJournalLinesBalanced(
      lines.map((l) => ({
        accountId: l.accountId,
        debitInr: Number(l.debitInr || 0),
        creditInr: Number(l.creditInr || 0),
      }))
    );
  }, [lines]);

  const pushQuery = (updates: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined || value === "") {
        params.delete(key);
      } else {
        params.set(key, String(value));
      }
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  const openPostModal = (mode: "manual" | "opening_balance") => {
    setSourceType(mode);
    setBranchId(branches[0]?.id ?? "");
    setEntryDate(getISTTodayISO());
    setReferenceNo("");
    setDescription(mode === "opening_balance" ? "Opening balance carryforward" : "");
    const equityAcct = accounts.find((a) => a.code === "3900")?.id ?? "";
    setLines([
      { key: `l-${Date.now()}-1`, accountId: "", debitInr: "", creditInr: "", description: "" },
      {
        key: `l-${Date.now()}-2`,
        accountId: mode === "opening_balance" ? equityAcct : "",
        debitInr: "",
        creditInr: "",
        description: "",
      },
    ]);
    setFormError(null);
    setPostOpen(true);
  };

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      { key: `l-${Date.now()}-${prev.length}`, accountId: "", debitInr: "", creditInr: "", description: "" },
    ]);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const handleSubmitJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!balancePreview.valid) {
      setFormError(balancePreview.error ?? "Ensure Debit total equals Credit total");
      return;
    }

    setSaving(true);
    const res = await postManualJournalAction({
      branchId,
      entryDate,
      description,
      sourceType,
      referenceNo,
      lines: lines.map((l) => ({
        accountId: l.accountId,
        debitInr: Number(l.debitInr || 0),
        creditInr: Number(l.creditInr || 0),
        description: l.description,
      })),
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setPostOpen(false);
    setFeedback({
      type: "ok",
      message: `Posted journal voucher ${res.data.entryNumber}.`,
    });
    router.refresh();
  };

  const handleSubmitReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setFormError(null);
    setSaving(true);
    const res = await reverseJournalEntryAction({
      journalEntryId: reverseTarget.id,
      reversalDate,
      reason: reversalReason,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setReverseTarget(null);
    setFeedback({
      type: "ok",
      message: `Posted reversal voucher ${res.data.entryNumber}. Original entry is sealed as reversed.`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<JournalEntryRecord>[] = [
    {
      key: "voucher",
      header: "Voucher #",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">
            {row.entry_number}
          </span>
          <div className="mt-0.5 text-xs text-slate-500">
            <DateTimeText value={row.entry_date} mode="date" /> · {row.branch_code}
          </div>
        </div>
      ),
    },
    {
      key: "source",
      header: "Origin",
      cell: (row) => (
        <Badge variant="default" className="uppercase">
          {row.source_type.replaceAll("_", " ")}
        </Badge>
      ),
    },
    {
      key: "description",
      header: "Narration & Reference",
      cell: (row) => (
        <div>
          <p className="line-clamp-2 max-w-md font-medium text-slate-900">{row.description}</p>
          {row.reference_no ? (
            <p className="text-xs text-slate-500">Ref: {row.reference_no}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "lines",
      header: "Lines",
      align: "right",
      cell: (row) => <span className="text-xs font-medium text-slate-700">{row.lines.length}</span>,
    },
    {
      key: "amount",
      header: "Debit = Credit",
      align: "right",
      cell: (row) => (
        <CurrencyText
          value={row.total_debit_inr}
          className="font-mono text-sm font-semibold text-slate-900"
        />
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
        <div className="flex items-center justify-end gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDetailEntry(row)}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Lines
          </Button>
          {canReverse && row.status === "posted" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setReverseTarget(row);
                setReversalDate(getISTTodayISO());
                setReversalReason("");
                setFormError(null);
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reverse
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Double-Entry Journal Vouchers"
        description="Immutable General Ledger journal entries enforced with commit-time Debit = Credit balancing and open-period cut-offs."
        actions={
          <>
            <Link
              href="/finance/ledger"
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              General Ledger
            </Link>
            {canPost ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => openPostModal("opening_balance")}
                >
                  Opening Balance
                </Button>
                <Button type="button" onClick={() => openPostModal("manual")}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Post Journal Voucher
                </Button>
              </>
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

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="min-w-44">
          <Label htmlFor="jv-branch-filter">Branch</Label>
          <Select
            id="jv-branch-filter"
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              pushQuery({ branchId: e.target.value, page: 1 });
            }}
          >
            <option value="">All Accessible Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-44">
          <Label htmlFor="jv-source-filter">Origin Type</Label>
          <Select
            id="jv-source-filter"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              pushQuery({ sourceType: e.target.value, page: 1 });
            }}
          >
            <option value="">All Sources</option>
            <option value="manual">Manual Journal</option>
            <option value="opening_balance">Opening Balance</option>
            <option value="invoice">Student Invoice</option>
            <option value="payment">Fee Payment</option>
            <option value="credit_note">Credit Note</option>
            <option value="refund">Student Refund</option>
            <option value="expense">Operating Expense</option>
            <option value="vendor_bill">Vendor Bill (AP)</option>
            <option value="vendor_payment">Vendor Payment</option>
            <option value="transfer">Contra Transfer</option>
            <option value="reversal">Reversal</option>
          </Select>
        </div>
        <div className="ml-auto flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => pushQuery({ q: search.trim(), page: 1 })}
          >
            Apply Search
          </Button>
        </div>
      </div>

      <DataTable
        caption="Posted Double-Entry Journal Vouchers"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search voucher #, reference, or narration (click Apply Search)..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No journal entries found for the selected criteria."
      />

      {/* Post Manual / Opening Balance Journal Modal */}
      <ModalDialog
        open={postOpen}
        onClose={() => setPostOpen(false)}
        title={
          sourceType === "opening_balance"
            ? "Post Opening Balance Voucher"
            : "Post Manual Journal Voucher"
        }
        description="Posted vouchers are immutable once committed. Corrections require a reversal entry."
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleSubmitJournal} className="space-y-4">
          {formError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            >
              {formError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <Label htmlFor="jv-branch">Branch *</Label>
              <Select
                id="jv-branch"
                required
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="jv-date">Entry Date (IST) *</Label>
              <Input
                id="jv-date"
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="jv-type">Voucher Type *</Label>
              <Select
                id="jv-type"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as "manual" | "opening_balance")}
              >
                <option value="manual">Manual Adjustment</option>
                <option value="opening_balance">Opening Balance</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="jv-ref">Reference No</Label>
              <Input
                id="jv-ref"
                placeholder="e.g. DOC-2026-01"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="jv-desc">Narration *</Label>
            <Input
              id="jv-desc"
              required
              minLength={3}
              placeholder="Explain accounting purpose (e.g. Accrue Dec 2026 electricity bill)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Journal Lines (Debit vs Credit)
              </span>
              <Button type="button" variant="outline" size="sm" onClick={addLine}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Line
              </Button>
            </div>

            {lines.map((line, idx) => (
              <div
                key={line.key}
                className="grid items-end gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-12"
              >
                <div className="sm:col-span-5">
                  <Label htmlFor={`jv-acct-${line.key}`}>GL Account #{idx + 1} *</Label>
                  <Select
                    id={`jv-acct-${line.key}`}
                    required
                    value={line.accountId}
                    onChange={(e) => updateLine(line.key, { accountId: e.target.value })}
                  >
                    <option value="">Select GL account...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor={`jv-dr-${line.key}`}>Debit (₹)</Label>
                  <Input
                    id={`jv-dr-${line.key}`}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={line.debitInr}
                    onChange={(e) =>
                      updateLine(line.key, {
                        debitInr: e.target.value,
                        creditInr: Number(e.target.value) > 0 ? "" : line.creditInr,
                      })
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor={`jv-cr-${line.key}`}>Credit (₹)</Label>
                  <Input
                    id={`jv-cr-${line.key}`}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={line.creditInr}
                    onChange={(e) =>
                      updateLine(line.key, {
                        creditInr: e.target.value,
                        debitInr: Number(e.target.value) > 0 ? "" : line.debitInr,
                      })
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor={`jv-note-${line.key}`}>Line Note</Label>
                  <Input
                    id={`jv-note-${line.key}`}
                    placeholder="Optional"
                    value={line.description}
                    onChange={(e) => updateLine(line.key, { description: e.target.value })}
                  />
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={lines.length <= 2}
                    aria-label={`Remove line ${idx + 1}`}
                    onClick={() => removeLine(line.key)}
                  >
                    <Trash2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
              <div className="flex items-center gap-4 font-mono">
                <span>
                  Total Debit: <strong><CurrencyText value={balancePreview.totalDebit} /></strong>
                </span>
                <span>
                  Total Credit: <strong><CurrencyText value={balancePreview.totalCredit} /></strong>
                </span>
              </div>
              <span
                className={
                  balancePreview.valid
                    ? "font-semibold text-emerald-700"
                    : "font-semibold text-rose-700"
                }
              >
                {balancePreview.valid
                  ? "Balanced (Ready to Post)"
                  : balancePreview.error ?? "Unbalanced"}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setPostOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Posting..." : "Post Immutable Voucher"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Inspect Journal Lines Modal */}
      <ModalDialog
        open={Boolean(detailEntry)}
        onClose={() => setDetailEntry(null)}
        title={detailEntry ? `Voucher ${detailEntry.entry_number}` : "Voucher Lines"}
        description={detailEntry?.description}
        maxWidthClass="max-w-3xl"
      >
        {detailEntry ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <StatusBadge status={detailEntry.status} />
              <span>Date: <DateTimeText value={detailEntry.entry_date} mode="date" /></span>
              <span>Branch: {detailEntry.branch_code}</span>
              <span>Origin: {detailEntry.source_type}</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left">#</th>
                    <th scope="col" className="px-3 py-2 text-left">GL Account</th>
                    <th scope="col" className="px-3 py-2 text-left">Memo</th>
                    <th scope="col" className="px-3 py-2 text-right">Debit</th>
                    <th scope="col" className="px-3 py-2 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailEntry.lines.map((line) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2 text-xs text-slate-500">{line.line_no}</td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          {line.account_code}
                        </span>{" "}
                        <span className="text-slate-900">{line.account_name}</span>
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600">{line.description ?? "—"}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs">
                        {line.debit_inr > 0 ? <CurrencyText value={line.debit_inr} /> : "—"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-xs">
                        {line.credit_inr > 0 ? <CurrencyText value={line.credit_inr} /> : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                  <tr>
                    <td colSpan={3} className="px-3 py-2 text-right text-xs uppercase text-slate-600">
                      Totals
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs">
                      <CurrencyText value={detailEntry.total_debit_inr} />
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs">
                      <CurrencyText value={detailEntry.total_credit_inr} />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {/* Reversal Modal */}
      <ModalDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={reverseTarget ? `Reverse Voucher ${reverseTarget.entry_number}` : "Reverse Voucher"}
        description="Creates an immutable mirror journal swapping Debits and Credits while keeping the full audit trail intact."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmitReversal} className="space-y-4">
          {formError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
            >
              {formError}
            </div>
          ) : null}
          <div>
            <Label htmlFor="rev-date">Reversal Posting Date (IST) *</Label>
            <Input
              id="rev-date"
              type="date"
              required
              value={reversalDate}
              onChange={(e) => setReversalDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="rev-reason">Audit Reason for Reversal *</Label>
            <Textarea
              id="rev-reason"
              required
              minLength={3}
              rows={3}
              placeholder="Explain why this entry is being reversed..."
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setReverseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={saving}>
              {saving ? "Reversing..." : "Post Mirror Reversal"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
