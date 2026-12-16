"use client";

import Link from "next/link";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { triggerDownload } from "@/lib/utils/download";
import type { AssetRow } from "@/modules/assets/queries";

interface AssetWarrantyClientProps {
  todayIst: string;
  expired: AssetRow[];
  expiring30: AssetRow[];
  expiring60: AssetRow[];
  allTracked: AssetRow[];
}

export function AssetWarrantyClient({
  todayIst,
  expired,
  expiring30,
  expiring60,
  allTracked,
}: AssetWarrantyClientProps) {
  const columns: DataTableColumn<AssetRow>[] = [
    {
      key: "asset",
      header: "Asset",
      cell: (row) => (
        <div>
          <Link href={`/assets/${row.id}`} className="font-semibold text-slate-900 hover:underline">
            {row.asset_name}
          </Link>
          <p className="font-mono text-xs text-slate-500">{row.asset_code}</p>
        </div>
      ),
    },
    {
      key: "provider",
      header: "Warranty Provider & Ref",
      cell: (row) => (
        <div>
          <p className="text-sm text-slate-800">{row.warranty_provider ?? "—"}</p>
          <p className="font-mono text-xs text-slate-500">{row.warranty_reference_no ?? "—"}</p>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Expiry Date (IST)",
      cell: (row) =>
        row.warranty_end_date ? <DateTimeText value={row.warranty_end_date} mode="date" /> : "—",
    },
    {
      key: "rem",
      header: "Days Remaining",
      align: "right",
      cell: (row) => {
        if (row.warranty_days_remaining === null) return "—";
        if (row.warranty_days_remaining < 0) return `${Math.abs(row.warranty_days_remaining)}d overdue`;
        return `${row.warranty_days_remaining}d left`;
      },
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <StatusBadge
          status={
            row.warranty_status === "expiring_30" || row.warranty_status === "expiring_60"
              ? "expiring_soon"
              : row.warranty_status
          }
          label={
            row.warranty_status === "expiring_30"
              ? "Expiring ≤30d"
              : row.warranty_status === "expiring_60"
                ? "Expiring ≤60d"
                : undefined
          }
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Warranty Tracking & Expiry Alerts"
        description={`Real-time warranty expiration checks relative to ${todayIst} (IST).`}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-rose-600">
              Expired Warranties
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-rose-700">{expired.length}</p>
            <p className="text-xs text-slate-500">Out-of-warranty equipment</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-amber-600">
              Expiring Within 30 Days
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-700">{expiring30.length}</p>
            <p className="text-xs text-slate-500">Immediate renewal review</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-blue-600">
              Expiring Within 31–60 Days
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">{expiring60.length}</p>
            <p className="text-xs text-slate-500">Upcoming coverage renewals</p>
          </CardContent>
        </Card>
      </div>

      <DataTable
        caption="Equipment warranty coverage register"
        columns={columns}
        rows={allTracked}
        rowKey={(r) => r.id}
        onExportCsv={() => triggerDownload("/api/exports/assets_warranty?format=csv")}
        onExportXlsx={() => triggerDownload("/api/exports/assets_warranty?format=xlsx")}
        emptyMessage="No assets with recorded warranty dates yet."
      />
    </div>
  );
}
