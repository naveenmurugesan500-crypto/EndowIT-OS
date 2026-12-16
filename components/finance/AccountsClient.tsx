"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, Power, ShieldCheck } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  createAccountAction,
  toggleAccountActiveAction,
} from "@/modules/finance/accounts/actions";
import type { ChartAccountRecord } from "@/modules/finance/accounts/queries";

interface AccountsClientProps {
  accounts: ChartAccountRecord[];
  openPeriodCount: number;
  canManage: boolean;
  canManagePeriods: boolean;
}

const ACCOUNT_TYPE_LABELS: Record<ChartAccountRecord["account_type"], string> = {
  asset: "Asset",
  liability: "Liability",
  equity: "Equity",
  income: "Income",
  expense: "Expense",
};

const DEFAULT_NORMAL_SIDE: Record<ChartAccountRecord["account_type"], "debit" | "credit"> = {
  asset: "debit",
  expense: "debit",
  liability: "credit",
  equity: "credit",
  income: "credit",
};

export function AccountsClient({
  accounts,
  openPeriodCount,
  canManage,
  canManagePeriods,
}: AccountsClientProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<string>("all");
  const [modalOpen, setModalOpen] = React.useState(false);

  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [accountType, setAccountType] =
    React.useState<ChartAccountRecord["account_type"]>("expense");
  const [normalBalance, setNormalBalance] = React.useState<"debit" | "credit">("debit");
  const [subType, setSubType] = React.useState("operating");
  const [parentId, setParentId] = React.useState("");
  const [description, setDescription] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const groupAccounts = React.useMemo(
    () => accounts.filter((a) => a.is_group),
    [accounts]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      if (typeFilter !== "all" && a.account_type !== typeFilter) return false;
      if (!q) return true;
      return (
        a.code.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.sub_type ?? "").toLowerCase().includes(q)
      );
    });
  }, [accounts, search, typeFilter]);

  const counts = React.useMemo(() => {
    const active = accounts.filter((a) => a.is_active).length;
    const balanceSheet = accounts.filter(
      (a) => a.account_type === "asset" || a.account_type === "liability" || a.account_type === "equity"
    ).length;
    const pnl = accounts.filter(
      (a) => a.account_type === "income" || a.account_type === "expense"
    ).length;
    return { active, balanceSheet, pnl };
  }, [accounts]);

  const handleOpenCreate = () => {
    setCode("");
    setName("");
    setAccountType("expense");
    setNormalBalance("debit");
    setSubType("operating");
    setParentId("");
    setDescription("");
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await createAccountAction({
      code,
      name,
      accountType,
      subType,
      normalBalance,
      parentId: parentId || null,
      description,
      isGroup: false,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setModalOpen(false);
    setFeedback({
      type: "ok",
      message: `Created GL account ${res.data.code}.`,
    });
    router.refresh();
  };

  const handleToggleActive = async (row: ChartAccountRecord) => {
    setBusyId(row.id);
    setFeedback(null);
    const res = await toggleAccountActiveAction({
      accountId: row.id,
      isActive: !row.is_active,
    });
    setBusyId(null);

    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }

    setFeedback({
      type: "ok",
      message: `Account ${row.code} marked ${row.is_active ? "inactive" : "active"}.`,
    });
    router.refresh();
  };

  const columns: DataTableColumn<ChartAccountRecord>[] = [
    {
      key: "code",
      header: "Account Code & Name",
      cell: (row) => (
        <div className={row.is_group ? "font-semibold text-slate-900" : "pl-2"}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-800">
              {row.code}
            </span>
            <span className={row.is_group ? "font-semibold text-slate-900" : "font-medium text-slate-900"}>
              {row.name}
            </span>
            {row.is_system ? (
              <Badge variant="info">
                <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                System
              </Badge>
            ) : null}
            {row.is_group ? <Badge variant="default">Group</Badge> : null}
          </div>
          {row.description ? (
            <p className="mt-0.5 text-xs text-slate-500">{row.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "type",
      header: "Class",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800">
            {ACCOUNT_TYPE_LABELS[row.account_type]}
          </div>
          {row.sub_type ? <div className="text-slate-500">{row.sub_type}</div> : null}
        </div>
      ),
    },
    {
      key: "normal",
      header: "Normal Side",
      cell: (row) => (
        <span className="text-xs font-medium uppercase tracking-wide text-slate-600">
          {row.normal_balance}
        </span>
      ),
    },
    {
      key: "debit",
      header: "Total Debit",
      align: "right",
      cell: (row) =>
        row.is_group ? (
          <span className="text-xs text-slate-400">—</span>
        ) : (
          <CurrencyText value={row.total_debit_inr} className="font-mono text-xs" />
        ),
    },
    {
      key: "credit",
      header: "Total Credit",
      align: "right",
      cell: (row) =>
        row.is_group ? (
          <span className="text-xs text-slate-400">—</span>
        ) : (
          <CurrencyText value={row.total_credit_inr} className="font-mono text-xs" />
        ),
    },
    {
      key: "balance",
      header: "Net Balance",
      align: "right",
      cell: (row) =>
        row.is_group ? (
          <span className="text-xs text-slate-400">—</span>
        ) : (
          <CurrencyText
            value={row.net_balance_inr}
            className="font-mono text-sm font-semibold text-slate-900"
          />
        ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.is_active ? "active" : "inactive"} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) =>
        canManage && !row.is_group ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busyId === row.id}
            onClick={() => handleToggleActive(row)}
          >
            <Power className="h-3.5 w-3.5" aria-hidden="true" />
            {row.is_active ? "Deactivate" : "Activate"}
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chart of Accounts"
        description="Structured Indian Academy GL hierarchy with live balances and system-protected tax & control accounts."
        actions={
          <>
            {canManagePeriods ? (
              <Link
                href="/finance/periods"
                className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                Financial Periods ({openPeriodCount} open)
              </Link>
            ) : null}
            {canManage ? (
              <Button type="button" onClick={handleOpenCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New GL Account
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Active GL Accounts
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{counts.active}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Balance Sheet Heads
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{counts.balanceSheet}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Income & Expense Heads
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{counts.pnl}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Open Fiscal Periods
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">{openPeriodCount}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(["all", "asset", "liability", "equity", "income", "expense"] as const).map((t) => (
          <Button
            key={t}
            type="button"
            size="sm"
            variant={typeFilter === t ? "default" : "outline"}
            onClick={() => setTypeFilter(t)}
          >
            {t === "all" ? "All Classes" : ACCOUNT_TYPE_LABELS[t]}
          </Button>
        ))}
      </div>

      <DataTable
        caption="EndowIT Academy Chart of Accounts"
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by account code, name, or sub-type..."
        emptyMessage="No Chart of Accounts entries match your filter."
      />

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add GL Account"
        description="Create a custom ledger account (system control accounts remain locked)."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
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
              <Label htmlFor="coa-code">4-Digit Code *</Label>
              <Input
                id="coa-code"
                required
                pattern="\d{4}"
                maxLength={4}
                inputMode="numeric"
                placeholder="5800"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="coa-type">Account Class *</Label>
              <Select
                id="coa-type"
                value={accountType}
                onChange={(e) => {
                  const next = e.target.value as ChartAccountRecord["account_type"];
                  setAccountType(next);
                  setNormalBalance(DEFAULT_NORMAL_SIDE[next]);
                }}
              >
                <option value="asset">Asset</option>
                <option value="liability">Liability</option>
                <option value="equity">Equity</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="coa-name">Account Name *</Label>
            <Input
              id="coa-name"
              required
              minLength={3}
              placeholder="e.g. Placement Event & Hackathon Expense"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="coa-normal">Normal Balance *</Label>
              <Select
                id="coa-normal"
                value={normalBalance}
                onChange={(e) => setNormalBalance(e.target.value as "debit" | "credit")}
              >
                <option value="debit">Debit</option>
                <option value="credit">Credit</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="coa-subtype">Sub-Type</Label>
              <Input
                id="coa-subtype"
                placeholder="operating"
                value={subType}
                onChange={(e) => setSubType(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="coa-parent">Parent Group</Label>
              <Select
                id="coa-parent"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">Auto / None</option>
                {groupAccounts.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.code} — {g.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="coa-desc">Description</Label>
            <Textarea
              id="coa-desc"
              rows={2}
              placeholder="Optional usage guideline for accounting staff..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Account"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
