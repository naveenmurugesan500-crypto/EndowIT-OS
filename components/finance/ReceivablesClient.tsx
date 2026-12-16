"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CreditCard, Download } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import type { BranchOption } from "@/modules/academics/branches/queries";
import type { ArAgingRow } from "@/modules/finance/payments/queries";

interface ReceivablesClientProps {
  rows: ArAgingRow[];
  buckets: {
    current: number;
    d1_30: number;
    d31_60: number;
    d61_90: number;
    over_90: number;
    total: number;
  };
  branches: BranchOption[];
  canCollect: boolean;
  canExport: boolean;
}

const BUCKET_LABELS: Record<ArAgingRow["aging_bucket"], string> = {
  current: "Not Overdue",
  "1_30": "1–30 Days Overdue",
  "31_60": "31–60 Days Overdue",
  "61_90": "61–90 Days Overdue",
  over_90: "90+ Days Overdue",
};

export function ReceivablesClient({
  rows,
  buckets,
  branches,
  canCollect,
  canExport,
}: ReceivablesClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [search, setSearch] = React.useState(searchParams.get("q") ?? "");
  const [branchId, setBranchId] = React.useState(searchParams.get("branchId") ?? "");
  const [bucket, setBucket] = React.useState(searchParams.get("bucket") ?? "");

  const pushQuery = (updates: Record<string, string | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v) params.delete(k);
      else params.set(k, v);
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  const columns: DataTableColumn<ArAgingRow>[] = [
    {
      key: "inv",
      header: "Invoice #",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">
            {row.invoice_number}
          </span>
          <div className="text-xs text-slate-500">
            Issued <DateTimeText value={row.issue_date} mode="date" /> · {row.branch_code ?? "MAIN"}
          </div>
        </div>
      ),
    },
    {
      key: "student",
      header: "Student",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.student_name}</div>
          <div className="text-xs text-slate-500">
            {row.student_code} {row.student_phone ? `· ${row.student_phone}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "due",
      header: "Due Date & Aging",
      cell: (row) => (
        <div>
          <DateTimeText value={row.due_date} mode="date" className="text-xs font-medium text-slate-800" />
          <div className="mt-0.5">
            <Badge variant={row.days_past_due > 30 ? "danger" : row.days_past_due > 0 ? "warning" : "info"}>
              {BUCKET_LABELS[row.aging_bucket]}
            </Badge>
          </div>
        </div>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      cell: (row) => <CurrencyText value={row.total_inr} className="font-mono text-xs" />,
    },
    {
      key: "paid",
      header: "Settled",
      align: "right",
      cell: (row) => (
        <CurrencyText value={row.paid_inr + row.credited_inr} className="font-mono text-xs text-emerald-700" />
      ),
    },
    {
      key: "balance",
      header: "Outstanding",
      align: "right",
      cell: (row) => (
        <CurrencyText value={row.balance_inr} className="font-mono text-sm font-semibold text-amber-700" />
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      cell: (row) =>
        canCollect ? (
          <Link
            href={`/finance/payments?studentId=${row.student_id}&invoiceId=${row.invoice_id}`}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
          >
            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
            Collect
          </Link>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts Receivable & Fee Aging"
        description="Track unpaid student fee installments bucketed by due date in IST (Current, 1–30, 31–60, 61–90, 90+ days)."
        actions={
          canExport ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => triggerDownload("/api/exports/ar_aging?format=xlsx")}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export AR Aging (XLSX)
            </Button>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase text-slate-500">Total AR Due</p>
            <p className="mt-1 font-mono text-lg font-bold text-slate-900">
              <CurrencyText value={buckets.total} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase text-slate-500">Current</p>
            <p className="mt-1 font-mono text-lg font-bold text-blue-700">
              <CurrencyText value={buckets.current} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase text-slate-500">1–30 Days</p>
            <p className="mt-1 font-mono text-lg font-bold text-amber-700">
              <CurrencyText value={buckets.d1_30} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase text-slate-500">31–60 Days</p>
            <p className="mt-1 font-mono text-lg font-bold text-amber-700">
              <CurrencyText value={buckets.d31_60} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase text-slate-500">61–90 Days</p>
            <p className="mt-1 font-mono text-lg font-bold text-rose-700">
              <CurrencyText value={buckets.d61_90} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-[11px] font-medium uppercase text-slate-500">90+ Days</p>
            <p className="mt-1 font-mono text-lg font-bold text-rose-700">
              <CurrencyText value={buckets.over_90} />
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="min-w-44">
          <Label htmlFor="ar-branch">Branch</Label>
          <Select
            id="ar-branch"
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              pushQuery({ branchId: e.target.value });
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
        <div className="min-w-44">
          <Label htmlFor="ar-bucket">Aging Bucket</Label>
          <Select
            id="ar-bucket"
            value={bucket}
            onChange={(e) => {
              setBucket(e.target.value);
              pushQuery({ bucket: e.target.value });
            }}
          >
            <option value="">All Open Receivables</option>
            <option value="current">Current (Not Due)</option>
            <option value="1_30">1–30 Days</option>
            <option value="31_60">31–60 Days</option>
            <option value="61_90">61–90 Days</option>
            <option value="over_90">Over 90 Days</option>
          </Select>
        </div>
        <Button
          type="button"
          variant="outline"
          className="ml-auto"
          onClick={() => pushQuery({ q: search.trim() })}
        >
          Apply Search
        </Button>
      </div>

      <DataTable
        caption="Accounts Receivable Aging"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.invoice_id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search student code, name, or invoice #..."
        emptyMessage="Zero unpaid student receivables — all invoices are settled!"
      />
    </div>
  );
}
