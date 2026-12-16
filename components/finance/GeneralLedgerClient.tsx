"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, FileText } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import type { BranchOption } from "@/modules/academics/branches/queries";
import type { GeneralLedgerRow } from "@/modules/finance/journals/queries";

interface GeneralLedgerClientProps {
  rows: GeneralLedgerRow[];
  totalCount: number;
  totalDebitInr: number;
  totalCreditInr: number;
  page: number;
  pageSize: number;
  branches: BranchOption[];
  accounts: Array<{ id: string; code: string; name: string; account_type: string }>;
  canExport: boolean;
}

export function GeneralLedgerClient({
  rows,
  totalCount,
  totalDebitInr,
  totalCreditInr,
  page,
  pageSize,
  branches,
  accounts,
  canExport,
}: GeneralLedgerClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [accountId, setAccountId] = React.useState(searchParams.get("accountId") ?? "");
  const [branchId, setBranchId] = React.useState(searchParams.get("branchId") ?? "");
  const [dateFrom, setDateFrom] = React.useState(searchParams.get("dateFrom") ?? "");
  const [dateTo, setDateTo] = React.useState(searchParams.get("dateTo") ?? "");
  const [search, setSearch] = React.useState(searchParams.get("q") ?? "");

  const pushQuery = (updates: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined || v === "") params.delete(k);
      else params.set(k, String(v));
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  const columns: DataTableColumn<GeneralLedgerRow>[] = [
    {
      key: "date",
      header: "Date & Voucher",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">{row.entry_number}</span>
          <div className="text-xs text-slate-500">
            <DateTimeText value={row.entry_date} mode="date" /> · {row.branch_code}
          </div>
        </div>
      ),
    },
    {
      key: "account",
      header: "GL Account",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-800">
            {row.account_code}
          </span>{" "}
          <span className="font-medium text-slate-900">{row.account_name}</span>
          <div className="text-xs uppercase text-slate-500">{row.account_type}</div>
        </div>
      ),
    },
    {
      key: "source",
      header: "Source",
      cell: (row) => <Badge variant="default">{row.source_type}</Badge>,
    },
    {
      key: "narration",
      header: "Particulars / Sub-Ledger",
      cell: (row) => (
        <div>
          <p className="line-clamp-1 max-w-md text-slate-900">
            {row.line_description || row.entry_description}
          </p>
          {row.student_name ? (
            <p className="text-xs text-slate-500">
              Student: {row.student_name} ({row.student_code})
            </p>
          ) : row.vendor_name ? (
            <p className="text-xs text-slate-500">Vendor: {row.vendor_name}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "debit",
      header: "Debit",
      align: "right",
      cell: (row) =>
        row.debit_inr > 0 ? (
          <CurrencyText value={row.debit_inr} className="font-mono text-xs font-semibold text-slate-900" />
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: "credit",
      header: "Credit",
      align: "right",
      cell: (row) =>
        row.credit_inr > 0 ? (
          <CurrencyText value={row.credit_inr} className="font-mono text-xs font-semibold text-slate-900" />
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  const netVariance = Math.round((totalDebitInr - totalCreditInr) * 100) / 100;

  return (
    <div className="space-y-6">
      <PageHeader
        title="General Ledger"
        description="Line-by-line immutable audit view across every GL account, student sub-ledger, and vendor sub-ledger."
        actions={
          <>
            <Link
              href="/finance/journals"
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Journal Vouchers
            </Link>
            {canExport ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => triggerDownload("/api/exports/general_ledger?format=xlsx")}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export GL (XLSX)
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Filtered Debits
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              <CurrencyText value={totalDebitInr} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Filtered Credits
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              <CurrencyText value={totalCreditInr} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Net Movement (Dr - Cr)
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              <CurrencyText value={netVariance} />
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5">
        <div>
          <Label htmlFor="gl-account">GL Account</Label>
          <Select
            id="gl-account"
            value={accountId}
            onChange={(e) => {
              setAccountId(e.target.value);
              pushQuery({ accountId: e.target.value, page: 1 });
            }}
          >
            <option value="">All Accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="gl-branch">Branch</Label>
          <Select
            id="gl-branch"
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              pushQuery({ branchId: e.target.value, page: 1 });
            }}
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="gl-from">From Date</Label>
          <Input
            id="gl-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="gl-to">To Date</Label>
          <Input
            id="gl-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
        <div className="flex items-end gap-2">
          <Button
            type="button"
            className="w-full"
            onClick={() =>
              pushQuery({
                dateFrom,
                dateTo,
                q: search.trim(),
                page: 1,
              })
            }
          >
            Filter GL
          </Button>
        </div>
      </div>

      <DataTable
        caption="EndowIT Academy General Ledger Lines"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.line_id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search voucher #, narration, or account code..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No ledger postings match the selected filters."
      />
    </div>
  );
}
