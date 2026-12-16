"use client";

import * as React from "react";
import { AlertCircle } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import {
  AnalyticsAreaChart,
  AnalyticsBarChart,
  AnalyticsDonutChart,
  AnalyticsFunnelChart,
  AnalyticsHorizontalBarChart,
  AnalyticsPieChart,
} from "@/components/analytics/charts/AnalyticsCharts";
import { ChartContainer } from "@/components/analytics/charts/ChartContainer";
import type { CrmAnalyticsData } from "@/modules/analytics/queries";

export function CrmAnalyticsClient({
  data,
  tabsAccess,
}: {
  data: CrmAnalyticsData;
  tabsAccess: {
    overview: boolean;
    crm: boolean;
    academics: boolean;
    marketing: boolean;
  };
}) {
  const { range, filters, selected, summary, funnelStages, errorMessage } = data;
  const [counselorSearch, setCounselorSearch] = React.useState("");

  const filteredCounselors = data.byCounselor.filter((c) =>
    c.counselor.toLowerCase().includes(counselorSearch.trim().toLowerCase())
  );

  return (
    <div>
      <PageHeader
        title="CRM & Funnel Analytics"
        description={`Pipeline velocity, follow-up SLA, source conversion & counselor scorecards (${range.fromDate} to ${range.toDate} IST)`}
      />

      <AnalyticsFilterBar
        basePath="/analytics/crm"
        preset={range.preset}
        fromDate={range.fromDate}
        toDate={range.toDate}
        filters={filters}
        selected={selected}
        showCampaignAndSource={true}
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

      {/* CRM Summary Metric Strip */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Total Leads &amp; Qualification</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">{summary.totalLeads}</div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.qualifiedLeads} qualified ({summary.leadConversionRatePct}%)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Lead-to-Admission Rate</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-700">
              {summary.leadToAdmissionRatePct}%
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.enrolledAdmissions} enrolled admissions
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Follow-up SLA &amp; Overdue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              {summary.followupCompletionRatePct}% Completed
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.followupsCompleted}/{summary.followupsTotal} done ·{" "}
              <span className={summary.followupsOverdue > 0 ? "font-semibold text-rose-600" : ""}>
                {summary.followupsOverdue} overdue
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Response &amp; Conversion Time</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-lg font-bold text-slate-900">
              {summary.avgResponseHours !== null ? `${summary.avgResponseHours} hrs` : "Data Unavailable"}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Avg conversion:{" "}
              {summary.avgConversionDays !== null ? `${summary.avgConversionDays} days` : "Data Unavailable"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Funnel & Daily Lead Trend */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartContainer
          title="CRM Lead Conversion Funnel"
          subtitle="Distribution across live EndowIT CRM pipeline stages"
          isEmpty={summary.totalLeads === 0}
          emptyMessage="No CRM leads match the selected filters."
        >
          <AnalyticsFunnelChart steps={funnelStages} />
        </ChartContainer>

        <ChartContainer
          title="Lead Intake vs Admission Trend"
          subtitle="Daily capture volume in Asia/Kolkata"
          isEmpty={data.dailyTrend.length === 0}
          emptyMessage="No daily lead intake recorded for this range."
        >
          <AnalyticsAreaChart
            data={data.dailyTrend.map((d) => ({
              label: d.date,
              leads: d.leads,
              admissions: d.admissions,
            }))}
            series={[
              { key: "leads", label: "Leads", color: "#1e3a8a" },
              { key: "admissions", label: "Admissions", color: "#10b981" },
            ]}
          />
        </ChartContainer>
      </div>

      {/* Source, Course, Branch, Campaign, Lost Reasons */}
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <ChartContainer
          title="Leads by Initial Source"
          isEmpty={data.bySource.length === 0}
          emptyMessage="No lead source breakdown available."
        >
          <AnalyticsDonutChart
            centerLabel="Leads"
            data={data.bySource.map((s) => ({ label: s.label, value: s.count }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Leads by Interested Course"
          isEmpty={data.byCourse.length === 0}
          emptyMessage="No course demand breakdown available."
        >
          <AnalyticsHorizontalBarChart
            data={data.byCourse.map((c) => ({
              label: c.label,
              value: c.count,
              hint: `${c.enrolled} enrolled`,
            }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Lost & Not Interested Reasons"
          isEmpty={data.lostReasons.length === 0}
          emptyMessage="No lost lead reasons logged in this period."
        >
          <AnalyticsPieChart
            data={data.lostReasons.map((r) => ({ label: r.reason, value: r.count }))}
          />
        </ChartContainer>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartContainer
          title="Top Campaigns by Lead Volume"
          isEmpty={data.byCampaign.length === 0}
          emptyMessage="No campaign attribution records found."
        >
          <AnalyticsBarChart
            data={data.byCampaign.slice(0, 8).map((c) => ({
              label: c.label,
              value: c.count,
              hint: `${c.enrolled} admitted`,
            }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Leads by Academy Branch"
          isEmpty={data.byBranch.length === 0}
          emptyMessage="No branch breakdown available."
        >
          <AnalyticsHorizontalBarChart
            data={data.byBranch.map((b) => ({
              label: b.label,
              value: b.count,
              hint: `${b.enrolled} admitted`,
            }))}
          />
        </ChartContainer>
      </div>

      {/* Counselor Performance Scorecard */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div>
            <CardTitle className="text-sm font-semibold">Counselor Performance Scorecard</CardTitle>
            <p className="text-xs text-slate-500">Respects branch isolation and assigned-lead access controls</p>
          </div>
          <Input
            placeholder="Filter counselor name..."
            value={counselorSearch}
            onChange={(e) => setCounselorSearch(e.target.value)}
            className="h-8 w-56 text-xs"
          />
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {filteredCounselors.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">No counselor metrics available for selected filters.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-medium">Counselor</th>
                  <th className="py-2 text-right font-medium">Assigned</th>
                  <th className="py-2 text-right font-medium">Contacted</th>
                  <th className="py-2 text-right font-medium">Qualified</th>
                  <th className="py-2 text-right font-medium">Enrolled</th>
                  <th className="py-2 text-right font-medium">Conversion %</th>
                  <th className="py-2 text-right font-medium">Avg Response</th>
                </tr>
              </thead>
              <tbody>
                {filteredCounselors.map((c) => (
                  <tr key={c.counselor} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 font-semibold text-slate-900">{c.counselor}</td>
                    <td className="py-2 text-right">{c.assigned}</td>
                    <td className="py-2 text-right">{c.contacted}</td>
                    <td className="py-2 text-right">{c.qualified}</td>
                    <td className="py-2 text-right font-semibold text-emerald-700">{c.enrolled}</td>
                    <td className="py-2 text-right">{c.conversionRatePct}%</td>
                    <td className="py-2 text-right text-slate-600">
                      {c.avgResponseHours !== null ? `${c.avgResponseHours} hrs` : "Data Unavailable"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
