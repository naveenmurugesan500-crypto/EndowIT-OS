"use client";

import * as React from "react";
import { AlertCircle } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR } from "@/lib/utils/currency";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import {
  AnalyticsBarChart,
  AnalyticsDonutChart,
  AnalyticsHorizontalBarChart,
} from "@/components/analytics/charts/AnalyticsCharts";
import { ChartContainer } from "@/components/analytics/charts/ChartContainer";
import type { AnalyticsTabsAccess } from "@/modules/analytics/permissions";
import type { AssetAnalyticsData } from "@/modules/analytics/part2-queries";

export function AssetsAnalyticsClient({
  data,
  tabsAccess,
}: {
  data: AssetAnalyticsData;
  tabsAccess: AnalyticsTabsAccess;
}) {
  const { range, filters, selected, summary, errorMessage } = data;

  const statusSlices = [
    { label: "Available", value: summary.availableAssets, color: "#10b981" },
    { label: "Assigned", value: summary.assignedAssets, color: "#2563eb" },
    { label: "Under Maintenance", value: summary.maintenanceAssets, color: "#f59e0b" },
    { label: "Retired / Disposed", value: summary.retiredAssets, color: "#64748b" },
  ];

  return (
    <div>
      <PageHeader
        title="Asset & Equipment Analytics"
        description={`Academy equipment utilization, warranty expiry tracking, maintenance spend & assignment history (${range.fromDate} to ${range.toDate} IST)`}
      />

      <AnalyticsFilterBar
        basePath="/analytics/assets"
        preset={range.preset}
        fromDate={range.fromDate}
        toDate={range.toDate}
        filters={filters}
        selected={selected}
        showCampaignAndSource={false}
        showCourseFilter={false}
        tabsAccess={tabsAccess}
      />

      {errorMessage ? (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {/* Summary KPI Grid */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Registered Equipment</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">{summary.totalAssets} Assets</div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.availableAssets} avail · {summary.assignedAssets} assigned · {summary.maintenanceAssets} maint · {summary.retiredAssets} retired
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Total Purchase Value</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-900">
              <CurrencyText value={summary.totalPurchaseValueInr} />
            </div>
            <p className="mt-1 text-xs text-slate-500">Active non-archived assets</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Maintenance Expenses</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-rose-700">
              <CurrencyText value={summary.maintenanceExpensesInr} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Assignments in period: {summary.activeAssignmentsInPeriod} active, {summary.returnedAssignmentsInPeriod} returned
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Warranty Alerts</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-700">
              {summary.expiring30Count} (&le;30d)
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.expiring60Count} (&le;60d) · {summary.expiredWarrantyCount} expired
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <ChartContainer
          title="Asset Status Distribution"
          isEmpty={summary.totalAssets === 0}
          emptyMessage="No active assets registered yet."
        >
          <AnalyticsDonutChart centerLabel="Assets" data={statusSlices} />
        </ChartContainer>

        <ChartContainer
          title="Assets by Category"
          isEmpty={data.byCategory.length === 0}
          emptyMessage="No category breakdown available."
        >
          <AnalyticsHorizontalBarChart
            data={data.byCategory.map((c) => ({
              label: c.category,
              value: c.count,
              hint: formatINR(c.purchaseValueInr),
            }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Assets by Branch"
          isEmpty={data.byBranch.length === 0}
          emptyMessage="No branch asset breakdown available."
        >
          <AnalyticsBarChart
            data={data.byBranch.map((b) => ({
              label: b.branch,
              value: b.count,
              hint: `${b.assigned} assigned`,
            }))}
          />
        </ChartContainer>
      </div>

      {/* Tables: Warranty Expiries & Assignment History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Warranty Expiration Alerts (&le;60d / Expired)</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {data.warrantyAlerts.length === 0 ? (
              <p className="text-xs text-slate-500">No upcoming or expired warranty alerts.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2 font-medium">Asset</th>
                    <th className="py-2 font-medium">Branch</th>
                    <th className="py-2 font-medium">Expiry</th>
                    <th className="py-2 text-right font-medium">Days Left</th>
                  </tr>
                </thead>
                <tbody>
                  {data.warrantyAlerts.map((w) => (
                    <tr key={`${w.assetCode}-${w.expiryDate}`} className="border-b last:border-0">
                      <td className="py-2 font-medium text-slate-900">
                        {w.assetCode} · {w.assetName}
                      </td>
                      <td className="py-2 text-slate-600">{w.branchName}</td>
                      <td className="py-2"><DateTimeText value={w.expiryDate} mode="date" /></td>
                      <td
                        className={`py-2 text-right font-semibold ${
                          w.daysRemaining < 0
                            ? "text-rose-700"
                            : w.daysRemaining <= 30
                              ? "text-amber-700"
                              : "text-slate-700"
                        }`}
                      >
                        {w.daysRemaining < 0 ? `${Math.abs(w.daysRemaining)}d overdue` : `${w.daysRemaining}d`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Recent Asset Assignment &amp; Return History</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {data.recentAssignments.length === 0 ? (
              <p className="text-xs text-slate-500">No staff asset assignments recorded yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2 font-medium">Asset</th>
                    <th className="py-2 font-medium">Employee</th>
                    <th className="py-2 font-medium">Assigned</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentAssignments.map((a, idx) => (
                    <tr key={`${a.assetCode}-${a.assignedDate}-${idx}`} className="border-b last:border-0">
                      <td className="py-2 font-medium text-slate-900">{a.assetCode} · {a.assetName}</td>
                      <td className="py-2 text-slate-700">{a.employeeName}</td>
                      <td className="py-2"><DateTimeText value={a.assignedDate} mode="date" /></td>
                      <td className="py-2"><StatusBadge status={a.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
