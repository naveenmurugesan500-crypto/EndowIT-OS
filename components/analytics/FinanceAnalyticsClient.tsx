"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, ShieldCheck } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR } from "@/lib/utils/currency";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import {
  AnalyticsAreaChart,
  AnalyticsBarChart,
  AnalyticsHorizontalBarChart,
  AnalyticsLineChart,
  AnalyticsPieChart,
} from "@/components/analytics/charts/AnalyticsCharts";
import { ChartContainer } from "@/components/analytics/charts/ChartContainer";
import type { AnalyticsTabsAccess } from "@/modules/analytics/permissions";
import type { FinanceAnalyticsData } from "@/modules/analytics/part2-queries";

const AGING_LABELS: Record<string, string> = {
  current: "Current (Not Due)",
  "1_30": "1 - 30 Days Overdue",
  "31_60": "31 - 60 Days Overdue",
  "61_90": "61 - 90 Days Overdue",
  over_90: "90+ Days Overdue",
};

export function FinanceAnalyticsClient({
  data,
  tabsAccess,
}: {
  data: FinanceAnalyticsData;
  tabsAccess: AnalyticsTabsAccess;
}) {
  const { range, filters, selected, summary, errorMessage } = data;

  const fmtMaybe = (v: number | null) =>
    v !== null ? formatINR(v) : "Data Unavailable";

  return (
    <div>
      <PageHeader
        title="Finance & Ledger Analytics"
        description={`Double-entry General Ledger P&L, billed vs collected revenue, receivables/payables aging & liquidity (${range.fromDate} to ${range.toDate} IST)`}
      />

      <AnalyticsFilterBar
        basePath="/analytics/finance"
        preset={range.preset}
        fromDate={range.fromDate}
        toDate={range.toDate}
        filters={filters}
        selected={selected}
        showCampaignAndSource={false}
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

      {/* Ledger Reconciliation Status Banner */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-blue-950">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
          <span>
            <strong>General Ledger Source of Truth:</strong> Profit &amp; Loss computes directly from posted &amp; reversed journal entries in <code>general_ledger_v</code> (excluding draft/void invoices), distinguishing recognized income from billed and collected cash.
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {summary.isLedgerBalanced ? "Trial Balance Balanced" : "Check Unbalanced Entries"}
        </span>
      </div>

      {/* Primary KPI Grid */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Recognized Revenue (GL)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-slate-900">{fmtMaybe(summary.recognizedRevenueInr)}</div>
            <p className="mt-1 text-[11px] text-slate-500">Billed: {fmtMaybe(summary.billedRevenueInr)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Collected Revenue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-emerald-700">{fmtMaybe(summary.collectedRevenueInr)}</div>
            <p className="mt-1 text-[11px] text-slate-500">Refunds: {fmtMaybe(summary.refundsInr)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Recognized Expenses (GL)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-rose-700">{fmtMaybe(summary.recognizedExpensesInr)}</div>
            <p className="mt-1 text-[11px] text-slate-500">Approved/Paid Bills: {fmtMaybe(summary.operationalExpensesInr)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Net Profit (GL P&amp;L)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-blue-900">{fmtMaybe(summary.netProfitInr)}</div>
            <p className="mt-1 text-[11px] text-slate-500">Income - Recognized Expenses</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">AR / AP &amp; Liquidity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-0.5 text-xs">
            <div>AR: <strong className="text-amber-700">{fmtMaybe(summary.outstandingReceivablesInr)}</strong></div>
            <div>AP: <strong className="text-slate-900">{fmtMaybe(summary.accountsPayableInr)}</strong></div>
            <div>
              Cash: <strong>{fmtMaybe(summary.cashBalanceInr)}</strong> · Bank: <strong>{fmtMaybe(summary.bankBalanceInr)}</strong>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Trends Charts */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartContainer
          title="Monthly Revenue vs Expenses (GL)"
          subtitle="Posted double-entry ledger trends"
          isEmpty={data.monthlyTrends.length === 0}
          emptyMessage="No posted General Ledger income or expense entries in this range."
        >
          <AnalyticsAreaChart
            valueFormatter={(v) => formatINR(v)}
            data={data.monthlyTrends.map((m) => ({
              label: m.month,
              revenue: m.recognizedRevenueInr,
              expenses: m.recognizedExpensesInr,
            }))}
            series={[
              { key: "revenue", label: "Recognized Income", color: "#1e3a8a" },
              { key: "expenses", label: "Recognized Expenses", color: "#e11d48" },
            ]}
          />
        </ChartContainer>

        <ChartContainer
          title="Fee Collection Trend"
          subtitle="Completed student fee receipts net of refunds"
          isEmpty={data.feeCollectionTrend.length === 0}
          emptyMessage="No completed fee payments recorded in this period."
        >
          <AnalyticsLineChart
            valueFormatter={(v) => formatINR(v)}
            data={data.feeCollectionTrend.map((f) => ({
              label: f.date,
              collected: f.collectedInr,
            }))}
            series={[{ key: "collected", label: "Collected Fees (INR)", color: "#10b981" }]}
          />
        </ChartContainer>
      </div>

      {/* Breakdowns */}
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <ChartContainer
          title="Expense Categories"
          isEmpty={data.expenseCategories.length === 0}
          emptyMessage="No approved/paid operational expenses in range."
        >
          <AnalyticsPieChart
            valueFormatter={(v) => formatINR(v)}
            data={data.expenseCategories.map((e) => ({ label: e.category, value: e.amountInr }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Course-wise Billed Revenue"
          isEmpty={data.courseRevenue.length === 0}
          emptyMessage="No course invoice revenue in range."
        >
          <AnalyticsHorizontalBarChart
            valueFormatter={(v) => formatINR(v)}
            data={data.courseRevenue.slice(0, 8).map((c) => ({
              label: c.course,
              value: c.billedInr,
              hint: `Paid: ${formatINR(c.collectedInr)}`,
            }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Branch-wise Recognized Revenue"
          isEmpty={data.branchRevenue.length === 0}
          emptyMessage="No branch-level GL income entries found."
        >
          <AnalyticsBarChart
            valueFormatter={(v) => formatINR(v)}
            data={data.branchRevenue.map((b) => ({
              label: b.branch,
              value: b.recognizedRevenueInr,
              hint: `Net Profit: ${formatINR(b.netProfitInr)}`,
            }))}
          />
        </ChartContainer>
      </div>

      {/* AR & AP Aging Tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Accounts Receivable Aging</CardTitle>
          </CardHeader>
          <CardContent>
            {data.receivablesAging.length === 0 ? (
              <p className="text-xs text-slate-500">No open student receivables outstanding.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2 font-medium">Aging Bucket</th>
                    <th className="py-2 text-right font-medium">Invoices</th>
                    <th className="py-2 text-right font-medium">Balance Due</th>
                  </tr>
                </thead>
                <tbody>
                  {data.receivablesAging.map((r) => (
                    <tr key={r.bucket} className="border-b last:border-0">
                      <td className="py-2 font-medium text-slate-900">{AGING_LABELS[r.bucket] ?? r.bucket}</td>
                      <td className="py-2 text-right">{r.count}</td>
                      <td className="py-2 text-right font-semibold text-amber-700">
                        <CurrencyText value={r.amountInr} />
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
            <CardTitle className="text-sm font-semibold">Accounts Payable Aging</CardTitle>
          </CardHeader>
          <CardContent>
            {data.payablesAging.length === 0 ? (
              <p className="text-xs text-slate-500">No open vendor payables outstanding.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2 font-medium">Aging Bucket</th>
                    <th className="py-2 text-right font-medium">Bills</th>
                    <th className="py-2 text-right font-medium">Payable Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {data.payablesAging.map((r) => (
                    <tr key={r.bucket} className="border-b last:border-0">
                      <td className="py-2 font-medium text-slate-900">{AGING_LABELS[r.bucket] ?? r.bucket}</td>
                      <td className="py-2 text-right">{r.count}</td>
                      <td className="py-2 text-right font-semibold text-slate-900">
                        <CurrencyText value={r.amountInr} />
                      </td>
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
