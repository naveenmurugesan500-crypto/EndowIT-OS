"use client";

import { Download } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { triggerDownload } from "@/lib/utils/download";

interface AssetReportsClientProps {
  kpis: {
    totalAssets: number;
    totalPurchaseValueInr: number;
    totalMaintenanceCostInr: number;
    availableCount: number;
    assignedCount: number;
    maintenanceCount: number;
    retiredCount: number;
  };
  categoryBreakdown: Array<{ label: string; count: number; valueInr: number }>;
  branchBreakdown: Array<{ label: string; count: number; valueInr: number }>;
  departmentBreakdown: Array<{ label: string; count: number; valueInr: number }>;
}

export function AssetReportsClient({
  kpis,
  categoryBreakdown,
  branchBreakdown,
  departmentBreakdown,
}: AssetReportsClientProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Asset Reports & Analytics"
        description="Category-wise purchase value, branch & department distribution, maintenance cost summaries, and CSV/Excel exports."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => triggerDownload("/api/exports/assets_register?format=csv")}
            >
              <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Export Register CSV
            </Button>
            <Button
              type="button"
              onClick={() => triggerDownload("/api/exports/assets_register?format=xlsx")}
            >
              <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Export Register Excel
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Gross Asset Acquisition Value
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">
              <CurrencyText value={kpis.totalPurchaseValueInr} />
            </p>
            <p className="text-xs text-slate-500">Across {kpis.totalAssets} active assets</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Cumulative Maintenance Spend
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">
              <CurrencyText value={kpis.totalMaintenanceCostInr} />
            </p>
            <p className="text-xs text-slate-500">Scheduled & completed service orders</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Utilization Rate
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">
              {kpis.totalAssets > 0
                ? `${Math.round((kpis.assignedCount / kpis.totalAssets) * 100)}%`
                : "0%"}
            </p>
            <p className="text-xs text-slate-500">
              {kpis.assignedCount} assigned / {kpis.availableCount} available
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">By Category</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 text-sm">
            {categoryBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500">No assets recorded.</p>
            ) : (
              categoryBreakdown.map((item) => (
                <div key={item.label} className="flex justify-between py-2">
                  <span>
                    {item.label} ({item.count})
                  </span>
                  <CurrencyText value={item.valueInr} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">By Branch</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 text-sm">
            {branchBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500">No assets recorded.</p>
            ) : (
              branchBreakdown.map((item) => (
                <div key={item.label} className="flex justify-between py-2">
                  <span>
                    {item.label} ({item.count})
                  </span>
                  <CurrencyText value={item.valueInr} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">By Department</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 text-sm">
            {departmentBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500">No assets recorded.</p>
            ) : (
              departmentBreakdown.map((item) => (
                <div key={item.label} className="flex justify-between py-2">
                  <span>
                    {item.label} ({item.count})
                  </span>
                  <CurrencyText value={item.valueInr} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
