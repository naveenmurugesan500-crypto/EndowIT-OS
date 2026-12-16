"use client";

import * as React from "react";
import { AlertCircle, ShieldAlert } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { PageHeader } from "@/components/shared/PageHeader";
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
import type { HrAnalyticsData } from "@/modules/analytics/part2-queries";

export function HrAnalyticsClient({
  data,
  tabsAccess,
}: {
  data: HrAnalyticsData;
  tabsAccess: AnalyticsTabsAccess;
}) {
  const { range, filters, selected, summary, permissions, errorMessage } = data;
  const fmtInt = (v: number | null) =>
    v !== null ? new Intl.NumberFormat("en-IN").format(v) : "Data Unavailable";
  const fmtCurr = (v: number | null) =>
    v !== null ? formatINR(v) : "Data Unavailable";

  return (
    <div>
      <PageHeader
        title="HR & Payroll Analytics"
        description={`Aggregated workforce headcount, attendance, leave utilization, payroll cost & appraisals (${range.fromDate} to ${range.toDate} IST)`}
      />

      <AnalyticsFilterBar
        basePath="/analytics/hr"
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

      {!permissions.payroll ? (
        <div className="mb-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Confidential payroll, salary advances, and department pay metrics are hidden because your role does not hold <code>hr.payroll.view</code>. Workforce and attendance summaries remain visible subject to branch RLS.
          </span>
        </div>
      ) : null}

      {/* Summary Cards */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Employees</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-slate-900">{fmtInt(summary.totalEmployees)}</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Active: {fmtInt(summary.activeEmployees)} · Probation: {fmtInt(summary.probationEmployees)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Staff Attendance</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-blue-900">{fmtInt(summary.presentCount)} Present</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Late: {fmtInt(summary.lateCount)} · Avg Hrs: {summary.avgWorkingHours ?? "N/A"} · OT: {summary.overtimeHours ?? 0}h
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Leave Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-slate-900">{fmtInt(summary.leaveApproved)} Approved</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Pending: {fmtInt(summary.leavePending)} · Paid/Unpaid Days: {summary.leavePaidDays ?? 0}/{summary.leaveUnpaidDays ?? 0}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Net Payroll Cost</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-emerald-700">{fmtCurr(summary.totalNetPayrollInr)}</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Gross: {fmtCurr(summary.totalGrossPayrollInr)} · Adv Bal: {fmtCurr(summary.advancesOutstandingInr)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Reimbursements &amp; Reviews</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold text-slate-900">{fmtCurr(summary.reimbursementsPaidInr)}</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Reviews: {fmtInt(summary.performanceReviewsTotal)} · Avg Rating: {summary.performanceAvgRating ?? "Data Unavailable"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Headcount Charts */}
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <ChartContainer
          title="Employees by Department"
          isEmpty={data.byDepartment.length === 0}
          emptyMessage="No department headcount records available."
        >
          <AnalyticsHorizontalBarChart
            data={data.byDepartment.map((d) => ({
              label: d.label,
              value: d.count,
              hint: `${d.active} active`,
            }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Employees by Designation"
          isEmpty={data.byDesignation.length === 0}
          emptyMessage="No designation records available."
        >
          <AnalyticsDonutChart
            centerLabel="Staff"
            data={data.byDesignation.map((d) => ({ label: d.label, value: d.count }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Employees by Branch"
          isEmpty={data.byBranch.length === 0}
          emptyMessage="No branch headcount records available."
        >
          <AnalyticsBarChart
            data={data.byBranch.map((b) => ({
              label: b.label,
              value: b.count,
              hint: `${b.active} active`,
            }))}
          />
        </ChartContainer>
      </div>

      {/* Payroll & Performance */}
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartContainer
          title="Department-wise Approved Payroll"
          error={!permissions.payroll ? "Confidential payroll summary requires hr.payroll.view permission." : null}
          isEmpty={permissions.payroll && data.departmentPayroll.length === 0}
          emptyMessage="No approved or paid payroll batches recorded in this period."
        >
          <AnalyticsBarChart
            valueFormatter={(v) => formatINR(v)}
            data={data.departmentPayroll.map((d) => ({
              label: d.department,
              value: d.netPayInr,
              hint: `${d.runsCount} payslips`,
            }))}
          />
        </ChartContainer>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Monthly Payroll Batches &amp; Review Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {!permissions.payroll ? (
              <p className="text-slate-500">Data Unavailable — Missing payroll view permission.</p>
            ) : data.monthlyPayroll.length === 0 ? (
              <p className="text-slate-500">No monthly payroll runs posted in this date window.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2 font-medium">Month</th>
                    <th className="py-2 text-right font-medium">Employees</th>
                    <th className="py-2 text-right font-medium">Gross</th>
                    <th className="py-2 text-right font-medium">Net Pay</th>
                  </tr>
                </thead>
                <tbody>
                  {data.monthlyPayroll.map((m) => (
                    <tr key={m.month} className="border-b last:border-0">
                      <td className="py-2 font-semibold">{m.month}</td>
                      <td className="py-2 text-right">{m.employeeCount}</td>
                      <td className="py-2 text-right"><CurrencyText value={m.grossInr} /></td>
                      <td className="py-2 text-right font-semibold text-emerald-700"><CurrencyText value={m.netPayInr} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="border-t pt-3">
              <div className="mb-1.5 font-semibold text-slate-800">Performance Review Status</div>
              {data.performanceByStatus.length === 0 ? (
                <p className="text-slate-500">No performance reviews recorded in range.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {data.performanceByStatus.map((p) => (
                    <span key={p.status} className="rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-800">
                      {p.status}: {p.count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
