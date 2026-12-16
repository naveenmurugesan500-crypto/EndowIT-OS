"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR } from "@/lib/utils/currency";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import type { AnalyticsTabsAccess } from "@/modules/analytics/permissions";
import type { ManagementSummaryData } from "@/modules/analytics/part2-queries";

export function ManagementSummaryClient({
  data,
  tabsAccess,
}: {
  data: ManagementSummaryData;
  tabsAccess: AnalyticsTabsAccess;
}) {
  const { range, filters, selected, verifiedMetrics, derivedObservations, errorMessage } = data;
  const vm = verifiedMetrics;

  const fmtCurr = (v: number | null) => (v !== null ? formatINR(v) : "Data Unavailable");
  const fmtInt = (v: number | null) =>
    v !== null ? new Intl.NumberFormat("en-IN").format(v) : "Data Unavailable";
  const fmtPct = (v: number | null) => (v !== null ? `${v}%` : "Data Unavailable");

  return (
    <div>
      <PageHeader
        title="Executive Management Summary"
        description={`Verified monthly & quarterly board briefing across all operational modules (${range.fromDate} to ${range.toDate} IST)`}
      />

      <AnalyticsFilterBar
        basePath="/analytics/management"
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

      {/* Section 1: Verified Database Metrics Only */}
      <div className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            1. Verified Operational &amp; Financial Figures (Database Source)
          </h2>
          <span className="text-[11px] text-slate-500">
            Restricted or unrecorded sources display &ldquo;Data Unavailable&rdquo;
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">Lead Generation (CRM)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Total Leads</span>
                <strong>{vm.crm.available ? fmtInt(vm.crm.totalLeads) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">CRM Admissions</span>
                <strong>{vm.crm.available ? fmtInt(vm.crm.enrolledAdmissions) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Conversion Rate</span>
                <strong>{vm.crm.available ? fmtPct(vm.crm.conversionRatePct) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Overdue Follow-ups</span>
                <strong>{vm.crm.available ? fmtInt(vm.crm.followupsOverdue) : "Data Unavailable"}</strong>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">Admissions &amp; Academics</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">New Admissions</span>
                <strong>{vm.academics.available ? fmtInt(vm.academics.newAdmissions) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Active Students</span>
                <strong>{vm.academics.available ? fmtInt(vm.academics.activeStudents) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Attendance Rate</span>
                <strong>{vm.academics.available ? fmtPct(vm.academics.attendancePct) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Completion Rate</span>
                <strong>{vm.academics.available ? fmtPct(vm.academics.courseCompletionRatePct) : "Data Unavailable"}</strong>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">Finance &amp; Profitability (GL)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Recognized Revenue</span>
                <strong>{vm.finance.available ? fmtCurr(vm.finance.recognizedRevenueInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Recognized Expenses</span>
                <strong>{vm.finance.available ? fmtCurr(vm.finance.recognizedExpensesInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Net Profit (GL)</span>
                <strong className="text-emerald-700">{vm.finance.available ? fmtCurr(vm.finance.netProfitInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Outstanding Receivables</span>
                <strong>{vm.finance.available ? fmtCurr(vm.finance.outstandingReceivablesInr) : "Data Unavailable"}</strong>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">Marketing Efficiency</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Ad Spend</span>
                <strong>{vm.marketing.available ? fmtCurr(vm.marketing.spendInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Cost Per Lead (CPL)</span>
                <strong>{vm.marketing.available ? fmtCurr(vm.marketing.cplInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Cost Per Admission (CPA)</span>
                <strong>{vm.marketing.available ? fmtCurr(vm.marketing.cpaInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Verified ROAS</span>
                <strong>
                  {vm.marketing.available && vm.marketing.roas !== null
                    ? `${vm.marketing.roas}x`
                    : "Data Unavailable"}
                </strong>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">HR &amp; Workforce</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Active Employees</span>
                <strong>{vm.hr.available ? fmtInt(vm.hr.activeEmployees) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Approved/Paid Net Payroll</span>
                <strong>{vm.hr.available ? fmtCurr(vm.hr.netPayrollInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Avg Performance Rating</span>
                <strong>{vm.hr.available && vm.hr.avgPerformanceRating !== null ? vm.hr.avgPerformanceRating : "Data Unavailable"}</strong>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">Assets &amp; Operations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Registered Equipment</span>
                <strong>{vm.assets.available ? fmtInt(vm.assets.totalAssets) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Purchase Value</span>
                <strong>{vm.assets.available ? fmtCurr(vm.assets.purchaseValueInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Maintenance Spend</span>
                <strong>{vm.assets.available ? fmtCurr(vm.assets.maintenanceExpensesInr) : "Data Unavailable"}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Warranties Expiring (&le;30d)</span>
                <strong>{vm.assets.available ? fmtInt(vm.assets.expiring30Count) : "Data Unavailable"}</strong>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Section 2: Explicitly Separated Observations & Recommendations */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold text-slate-900">
            2. Operational Observations &amp; Recommendations (Derived from Verified Metrics)
          </CardTitle>
          <p className="text-xs text-slate-500">
            Analytical guidance clearly separated from raw financial &amp; operational accounting records.
          </p>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {derivedObservations.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <Info className="h-4 w-4 text-slate-500" />
              <span>
                No rule-triggered operational anomalies detected for {range.label}. Metrics remain within baseline thresholds.
              </span>
            </div>
          ) : (
            derivedObservations.map((obs, idx) => (
              <div
                key={`${obs.domain}-${idx}`}
                className={`rounded-lg border p-3 text-xs ${
                  obs.severity === "warning"
                    ? "border-amber-200 bg-amber-50/70 text-amber-950"
                    : obs.severity === "positive"
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                      : "border-blue-200 bg-blue-50/70 text-blue-950"
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {obs.severity === "warning" ? (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>{obs.domain}:</span>
                  <span>{obs.observation}</span>
                </div>
                <div className="mt-1 pl-5 text-[11px] opacity-90">
                  Recommendation: {obs.recommendation}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
