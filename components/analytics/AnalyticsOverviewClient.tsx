"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Banknote,
  Briefcase,
  CreditCard,
  GraduationCap,
  Megaphone,
  PhoneCall,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import { AnalyticsKpiCard } from "@/components/analytics/AnalyticsKpiCard";
import {
  AnalyticsAreaChart,
  AnalyticsHorizontalBarChart,
} from "@/components/analytics/charts/AnalyticsCharts";
import { ChartContainer } from "@/components/analytics/charts/ChartContainer";
import type { OverviewDashboardData } from "@/modules/analytics/queries";

interface AnalyticsOverviewClientProps {
  data: OverviewDashboardData;
  tabsAccess: {
    overview: boolean;
    crm: boolean;
    academics: boolean;
    marketing: boolean;
  };
}

export function AnalyticsOverviewClient({ data, tabsAccess }: AnalyticsOverviewClientProps) {
  const { range, filters, selected, kpis, trendSeries, sourceSnapshot, errorMessage } = data;
  const cmp = range.comparisonLabel;

  return (
    <div>
      <PageHeader
        title="Executive Analytics Overview"
        description={`Cross-functional academy performance for ${range.label} (${range.fromDate} to ${range.toDate} IST)`}
      />

      <AnalyticsFilterBar
        basePath="/analytics"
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

      {/* 12 Executive KPI Cards with Current, Previous Comparison & % Change */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AnalyticsKpiCard
          title="Total Leads"
          comparison={kpis.totalLeads}
          comparisonLabel={cmp}
          icon={<Users className="h-4 w-4 text-blue-700" />}
        />
        <AnalyticsKpiCard
          title="New Leads"
          comparison={kpis.newLeads}
          comparisonLabel={cmp}
          icon={<Users className="h-4 w-4 text-sky-600" />}
        />
        <AnalyticsKpiCard
          title="Contacted Leads"
          comparison={kpis.contactedLeads}
          comparisonLabel={cmp}
          icon={<PhoneCall className="h-4 w-4 text-indigo-600" />}
        />
        <AnalyticsKpiCard
          title="Qualified Leads"
          comparison={kpis.qualifiedLeads}
          comparisonLabel={cmp}
          icon={<TrendingUp className="h-4 w-4 text-emerald-600" />}
        />

        <AnalyticsKpiCard
          title="Total Admissions"
          comparison={kpis.totalAdmissions}
          comparisonLabel={cmp}
          icon={<UserCheck className="h-4 w-4 text-emerald-600" />}
        />
        <AnalyticsKpiCard
          title="Active Students"
          comparison={kpis.activeStudents}
          comparisonLabel={cmp}
          icon={<GraduationCap className="h-4 w-4 text-blue-800" />}
        />
        <AnalyticsKpiCard
          title="Total Revenue"
          comparison={kpis.totalRevenueInr}
          comparisonLabel={cmp}
          format="currency"
          icon={<Banknote className="h-4 w-4 text-emerald-700" />}
        />
        <AnalyticsKpiCard
          title="Outstanding Fees"
          comparison={kpis.outstandingFeesInr}
          comparisonLabel={cmp}
          format="currency"
          inverseTrendGood={true}
          icon={<CreditCard className="h-4 w-4 text-amber-600" />}
        />

        <AnalyticsKpiCard
          title="Total Expenses"
          comparison={kpis.totalExpensesInr}
          comparisonLabel={cmp}
          format="currency"
          inverseTrendGood={true}
          icon={<Wallet className="h-4 w-4 text-rose-600" />}
        />
        <AnalyticsKpiCard
          title="Net Profit"
          comparison={kpis.netProfitInr}
          comparisonLabel={cmp}
          format="currency"
          icon={<TrendingUp className="h-4 w-4 text-blue-900" />}
        />
        <AnalyticsKpiCard
          title="Total Employees"
          comparison={kpis.totalEmployees}
          comparisonLabel={cmp}
          icon={<Briefcase className="h-4 w-4 text-slate-600" />}
        />
        <AnalyticsKpiCard
          title="Marketing Spend"
          comparison={kpis.marketingSpendInr}
          comparisonLabel={cmp}
          format="currency"
          inverseTrendGood={true}
          icon={<Megaphone className="h-4 w-4 text-indigo-600" />}
        />
      </div>

      {/* Overview Visuals */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartContainer
          title="Daily Lead Capture & Admissions Trend"
          subtitle={`${range.fromDate} to ${range.toDate} (Asia/Kolkata)`}
          isEmpty={trendSeries.length === 0}
          emptyMessage="No lead or admission activity recorded in this date range."
        >
          <AnalyticsAreaChart
            data={trendSeries.map((pt) => ({
              label: pt.date,
              leads: pt.leads,
              admissions: pt.admissions,
            }))}
            series={[
              { key: "leads", label: "CRM Leads", color: "#1e3a8a" },
              { key: "admissions", label: "Confirmed Admissions", color: "#10b981" },
            ]}
          />
        </ChartContainer>

        <ChartContainer
          title="Leads by Initial Acquisition Source"
          subtitle="Ranked by initial CRM source attribution"
          isEmpty={sourceSnapshot.length === 0}
          emptyMessage="No source attribution records found for the selected filters."
        >
          <AnalyticsHorizontalBarChart
            data={sourceSnapshot.map((s) => ({
              label: s.label,
              value: s.count,
              hint: `${s.enrolled} admitted`,
            }))}
          />
        </ChartContainer>
      </div>

      {/* Drill-down Navigation Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        {tabsAccess.crm ? (
          <Card className="border-slate-200 transition-colors hover:border-blue-300">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">CRM Funnel &amp; Counselors</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-slate-600">
              <p>Stage funnel, response/conversion velocity, follow-up SLA &amp; lost lead analysis.</p>
              <Link
                href="/analytics/crm"
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
              >
                Open CRM Analytics <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {tabsAccess.academics ? (
          <Card className="border-slate-200 transition-colors hover:border-blue-300">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">Academics &amp; Outcomes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-slate-600">
              <p>Enrollment trends, batch occupancy, attendance %, assessment scores &amp; certificates.</p>
              <Link
                href="/analytics/academics"
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
              >
                Open Academics Analytics <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {tabsAccess.marketing ? (
          <Card className="border-slate-200 transition-colors hover:border-blue-300">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-blue-900">Marketing Attribution &amp; ROAS</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-slate-600">
              <p>Platform spend, CPL, CPA, UTMs, CRM admissions &amp; Finance-verified revenue ROAS.</p>
              <Link
                href="/analytics/marketing"
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
              >
                Open Marketing Analytics <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
