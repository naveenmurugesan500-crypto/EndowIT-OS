"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, CheckCircle2, Landmark, Plus } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BranchOption } from "@/modules/academics/branches/queries";
import {
  createBankAccountAction,
  reconcileBankTransactionAction,
  transferBankCashAction,
} from "@/modules/finance/banking/actions";
import type {
  BankCashAccountRecord,
  BankTransactionRecord,
} from "@/modules/finance/banking/queries";

interface BankingClientProps {
  accounts: BankCashAccountRecord[];
  transactions: BankTransactionRecord[];
  branches: BranchOption[];
  assetGlAccounts: Array<{ id: string; code: string; name: string }>;
  canManage: boolean;
  canReconcile: boolean;
}

export function BankingClient({
  accounts,
  transactions,
  branches,
  assetGlAccounts,
  canManage,
  canReconcile,
}: BankingClientProps) {
  const router = useRouter();
  const [accountFilter, setAccountFilter] = React.useState("all");
  const [recFilter, setRecFilter] = React.useState<"all" | "reconciled" | "unreconciled">("all");

  const [addOpen, setAddOpen] = React.useState(false);
  const [branchId, setBranchId] = React.useState(branches[0]?.id ?? "");
  const [glAccountId, setGlAccountId] = React.useState(
    assetGlAccounts.find((a) => a.code === "1100")?.id ?? assetGlAccounts[0]?.id ?? ""
  );
  const [name, setName] = React.useState("");
  const [accountKind, setAccountKind] = React.useState<"bank" | "cash" | "payment_gateway">("bank");
  const [bankName, setBankName] = React.useState("");
  const [maskedNo, setMaskedNo] = React.useState("");
  const [ifsc, setIfsc] = React.useState("");

  const [transferOpen, setTransferOpen] = React.useState(false);
  const [fromId, setFromId] = React.useState(accounts[0]?.id ?? "");
  const [toId, setToId] = React.useState(accounts[1]?.id ?? accounts[0]?.id ?? "");
  const [trAmt, setTrAmt] = React.useState("");
  const [trDate, setTrDate] = React.useState(getISTTodayISO());
  const [trRef, setTrRef] = React.useState("");
  const [trNotes, setTrNotes] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const filteredTx = React.useMemo(() => {
    return transactions.filter((tx) => {
      if (accountFilter !== "all" && tx.bank_account_id !== accountFilter) return false;
      if (recFilter === "reconciled" && !tx.is_reconciled) return false;
      if (recFilter === "unreconciled" && tx.is_reconciled) return false;
      return true;
    });
  }, [transactions, accountFilter, recFilter]);

  const totals = React.useMemo(() => {
    const bookBalance = accounts.reduce((s, a) => s + a.current_balance_inr, 0);
    const unreconciledCount = transactions.filter((t) => !t.is_reconciled).length;
    const reconciledNet = transactions
      .filter((t) => t.is_reconciled)
      .reduce((s, t) => s + (t.direction === "inflow" ? t.amount_inr : -t.amount_inr), 0);
    return { bookBalance, unreconciledCount, reconciledNet };
  }, [accounts, transactions]);

  const submitAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await createBankAccountAction({
      branchId,
      glAccountId,
      name,
      accountKind,
      bankName,
      accountNumberMasked: maskedNo,
      ifscCode: ifsc,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setAddOpen(false);
    setFeedback({ type: "ok", message: `Added bank/cash account "${name}".` });
    router.refresh();
  };

  const submitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await transferBankCashAction({
      fromAccountId: fromId,
      toAccountId: toId,
      amountInr: Number(trAmt || 0),
      transferDate: trDate,
      referenceNo: trRef,
      notes: trNotes,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setTransferOpen(false);
    setFeedback({
      type: "ok",
      message: `Posted contra transfer voucher ${res.data.entryNumber}. Both account balances & GL updated.`,
    });
    router.refresh();
  };

  const handleToggleReconcile = async (tx: BankTransactionRecord) => {
    setBusyId(tx.id);
    setFeedback(null);
    const res = await reconcileBankTransactionAction({
      transactionId: tx.id,
      statementDate: getISTTodayISO(),
      isReconciled: !tx.is_reconciled,
    });
    setBusyId(null);

    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }
    router.refresh();
  };

  const txColumns: DataTableColumn<BankTransactionRecord>[] = [
    {
      key: "date",
      header: "Date & Type",
      cell: (row) => (
        <div>
          <DateTimeText value={row.tx_date} mode="date" className="text-xs font-medium text-slate-900" />
          <div className="mt-0.5 flex items-center gap-1.5">
            <Badge variant="default" className="uppercase">
              {row.tx_type.replaceAll("_", " ")}
            </Badge>
            <span className="text-[11px] text-slate-500">{row.branch_code}</span>
          </div>
        </div>
      ),
    },
    {
      key: "acct",
      header: "Bank / Cash Account",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.bank_account_name}</div>
          {row.reference_no ? (
            <div className="font-mono text-xs text-slate-500">Ref: {row.reference_no}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "desc",
      header: "Particulars",
      cell: (row) => <span className="text-sm text-slate-700">{row.description}</span>,
    },
    {
      key: "amt",
      header: "Inflow / Outflow",
      align: "right",
      cell: (row) => (
        <span
          className={
            row.direction === "inflow"
              ? "font-mono text-sm font-semibold text-emerald-700"
              : "font-mono text-sm font-semibold text-rose-700"
          }
        >
          {row.direction === "inflow" ? "+" : "-"}
          <CurrencyText value={row.amount_inr} />
        </span>
      ),
    },
    {
      key: "rec",
      header: "Reconciliation",
      cell: (row) => (
        <div>
          <StatusBadge status={row.is_reconciled ? "reconciled" : "unreconciled"} />
          {row.statement_date ? (
            <div className="text-[11px] text-slate-500">
              Stmt <DateTimeText value={row.statement_date} mode="date" />
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Match",
      align: "right",
      cell: (row) =>
        canReconcile ? (
          <Button
            type="button"
            variant={row.is_reconciled ? "outline" : "default"}
            size="sm"
            disabled={busyId === row.id}
            onClick={() => handleToggleReconcile(row)}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {row.is_reconciled ? "Unmatch" : "Match Statement"}
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bank, Cash & Reconciliation"
        description="Manage branch bank accounts, petty cash counters, UPI clearing accounts, contra transfers, and statement reconciliation."
        actions={
          canManage ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setBranchId(branches[0]?.id ?? "");
                  setName("");
                  setBankName("");
                  setMaskedNo("");
                  setIfsc("");
                  setFormError(null);
                  setAddOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Bank / Cash Account
              </Button>
              <Button
                type="button"
                disabled={accounts.length < 2}
                onClick={() => {
                  setFromId(accounts[0]?.id ?? "");
                  setToId(accounts[1]?.id ?? accounts[0]?.id ?? "");
                  setTrAmt("");
                  setTrDate(getISTTodayISO());
                  setTrRef("");
                  setTrNotes("");
                  setFormError(null);
                  setTransferOpen(true);
                }}
              >
                <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                Contra Transfer
              </Button>
            </>
          ) : null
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

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Book Cash & Bank
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={totals.bookBalance} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Reconciled Statement Net
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">
              <CurrencyText value={totals.reconciledNet} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Unreconciled Entries
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-700">{totals.unreconciledCount}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((acc) => (
          <Card key={acc.id}>
            <CardContent className="pt-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium uppercase text-slate-500">
                    <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                    {acc.branch_code} · {acc.account_kind.replaceAll("_", " ")}
                  </div>
                  <h2 className="mt-1 font-semibold text-slate-900">{acc.name}</h2>
                  <p className="text-xs text-slate-500">
                    {acc.bank_name ?? "Internal"} · GL {acc.gl_account_label}
                  </p>
                </div>
                <StatusBadge status={acc.is_active ? "active" : "inactive"} />
              </div>
              <p className="mt-4 font-mono text-xl font-bold text-slate-900">
                <CurrencyText value={acc.current_balance_inr} />
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="min-w-52">
          <Label htmlFor="bank-tx-filter">Bank / Cash Account</Label>
          <Select id="bank-tx-filter" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
            <option value="all">All Accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                [{a.branch_code}] {a.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-44">
          <Label htmlFor="bank-rec-filter">Reconciliation Status</Label>
          <Select
            id="bank-rec-filter"
            value={recFilter}
            onChange={(e) => setRecFilter(e.target.value as typeof recFilter)}
          >
            <option value="all">All Transactions</option>
            <option value="unreconciled">Unreconciled Only</option>
            <option value="reconciled">Reconciled Only</option>
          </Select>
        </div>
      </div>

      <DataTable
        caption="Bank & Cash Book Transactions"
        columns={txColumns}
        rows={filteredTx}
        rowKey={(r) => r.id}
        emptyMessage="No bank or cash transactions recorded yet."
      />

      {/* Add Account Modal */}
      <ModalDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Bank / Cash Account"
        description="Link a branch bank account, cash drawer, or UPI clearing account to its asset GL account."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={submitAddAccount} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="ba-branch">Branch *</Label>
              <Select id="ba-branch" required value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="ba-kind">Account Type *</Label>
              <Select id="ba-kind" value={accountKind} onChange={(e) => setAccountKind(e.target.value as typeof accountKind)}>
                <option value="bank">Bank Account</option>
                <option value="cash">Cash Drawer</option>
                <option value="payment_gateway">UPI / Gateway Clearing</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="ba-name">Display Name *</Label>
            <Input id="ba-name" required minLength={3} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="ba-gl">Linked GL Control Account *</Label>
            <Select id="ba-gl" required value={glAccountId} onChange={(e) => setGlAccountId(e.target.value)}>
              {assetGlAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="ba-bank">Bank / Provider</Label>
              <Input id="ba-bank" value={bankName} onChange={(e) => setBankName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ba-masked">A/C No (Masked)</Label>
              <Input id="ba-masked" placeholder="XXXX1234" value={maskedNo} onChange={(e) => setMaskedNo(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ba-ifsc">IFSC Code</Label>
              <Input id="ba-ifsc" value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} />
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding..." : "Add Account"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Contra Transfer Modal */}
      <ModalDialog
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Contra Cash / Bank Transfer"
        description="Deposit cash counter funds into bank, settle UPI gateway to current account, or move funds between accounts."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={submitTransfer} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div>
            <Label htmlFor="tr-from">From Account (Credit) *</Label>
            <Select id="tr-from" required value={fromId} onChange={(e) => setFromId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  [{a.branch_code}] {a.name} (₹{a.current_balance_inr.toFixed(2)})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="tr-to">To Account (Debit) *</Label>
            <Select id="tr-to" required value={toId} onChange={(e) => setToId(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  [{a.branch_code}] {a.name} (₹{a.current_balance_inr.toFixed(2)})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="tr-amt">Amount (₹) *</Label>
              <Input
                id="tr-amt"
                type="number"
                required
                min="1"
                step="0.01"
                value={trAmt}
                onChange={(e) => setTrAmt(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="tr-date">Transfer Date (IST) *</Label>
              <Input id="tr-date" type="date" required value={trDate} onChange={(e) => setTrDate(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="tr-ref">Deposit Slip / UTR</Label>
              <Input id="tr-ref" value={trRef} onChange={(e) => setTrRef(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="tr-notes">Notes</Label>
              <Input id="tr-notes" value={trNotes} onChange={(e) => setTrNotes(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Transferring..." : "Post Contra Transfer"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
