"use client";

import * as React from "react";
import { AlertCircle, ShieldCheck } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR } from "@/lib/utils/currency";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import {
  AnalyticsAreaChart,
  AnalyticsBarChart,
  AnalyticsPieChart,
} from "@/components/analytics/charts/AnalyticsCharts";
import { ChartContainer } from "@/components/analytics/charts/ChartContainer";
import type { MarketingAnalyticsData } from "@/modules/analytics/queries";

export function MarketingAnalyticsClient({
  data,
  tabsAccess,
}: {
  data: MarketingAnalyticsData;
  tabsAccess: {
    overview: boolean;
    crm: boolean;
    academics: boolean;
    marketing: boolean;
  };
}) {
  const { range, filters, selected, summary, errorMessage } = data;

  const fmtMaybeCurrency = (v: number | null) =>
    v !== null ? <CurrencyText value={v} /> : <span className="text-slate-400">Data Unavailable</span>;

  return (
    <div>
      <PageHeader
        title="Marketing Attribution & ROAS Analytics"
        description={`Ad spend, CPL, CPA, platform comparisons & Finance-verified ROI (${range.fromDate} to ${range.toDate} IST)`}
      />

      <AnalyticsFilterBar
        basePath="/analytics/marketing"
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

      {/* Attribution Trust & Metric Separation Notice */}
      <div className="mb-6 flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-blue-950">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
        <div>
          <strong>Verified Metric Boundaries:</strong>{" "}
          <em>Platform Conversions</em> reflect self-reported ad platform counts;{" "}
          <em>CRM Admissions</em> reflect unique leads converted into Students in CRM;{" "}
          <em>Verified Revenue &amp; ROAS</em> strictly calculate paid non-void Finance invoices. Missing denominators or restricted revenue display{" "}
          <strong>Data Unavailable</strong> cleanly without fabrication.
        </div>
      </div>

      {/* Marketing KPI Strip */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Marketing Spend &amp; CPL</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              <CurrencyText value={summary.totalSpendInr} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              CPL: {summary.cplInr !== null ? formatINR(summary.cplInr) : "Data Unavailable"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">CRM Leads &amp; Admissions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-900">{summary.leadsGenerated} Leads</div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.crmConfirmedAdmissions} CRM admissions ({summary.conversionRatePct}%) ·{" "}
              {summary.platformReportedConversions} platform-reported
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Cost Per Admission (CPA)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              {summary.cpaInr !== null ? formatINR(summary.cpaInr) : "Data Unavailable"}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Spend / CRM-confirmed admissions
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Verified Revenue &amp; ROAS</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-700">
              {summary.financeVerifiedRevenueInr !== null
                ? formatINR(summary.financeVerifiedRevenueInr)
                : "Data Unavailable"}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              ROAS: {summary.roas !== null ? `${summary.roas}x` : "Data Unavailable"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartContainer
          title="Daily Spend & Lead Acquisition Trend"
          isEmpty={data.dailyTrend.length === 0}
          emptyMessage="No daily spend or lead records found for this date range."
        >
          <AnalyticsAreaChart
            data={data.dailyTrend.map((d) => ({
              label: d.date,
              leads: d.leads,
              admissions: d.admissions,
            }))}
            series={[
              { key: "leads", label: "CRM Leads", color: "#1e3a8a" },
              { key: "admissions", label: "CRM Admissions", color: "#10b981" },
            ]}
          />
        </ChartContainer>

        <ChartContainer
          title="Lead Volume by Acquisition Channel"
          isEmpty={data.byPlatform.every((p) => p.leads === 0)}
          emptyMessage="No leads attributed across platforms for these filters."
        >
          <AnalyticsPieChart
            data={data.byPlatform.map((p) => ({
              label: p.platform,
              value: p.leads,
            }))}
          />
        </ChartContainer>
      </div>

      <div className="mb-6">
        <ChartContainer
          title="Ad Spend by Platform (INR)"
          isEmpty={data.byPlatform.every((p) => p.spendInr === 0)}
          emptyMessage="No campaign spend recorded across platforms."
        >
          <AnalyticsBarChart
            valueFormatter={(v) => formatINR(v)}
            data={data.byPlatform
              .filter((p) => p.spendInr > 0)
              .map((p) => ({
                label: p.platform,
                value: p.spendInr,
                hint: `${p.leads} leads`,
              }))}
          />
        </ChartContainer>
      </div>

      {/* Platform Comparison Table */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-sm font-semibold">
            Channel &amp; Platform Comparison (Meta Ads vs Google Ads vs Website vs Organic vs Manual)
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {data.byPlatform.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">No platform performance metrics found.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-medium">Platform</th>
                  <th className="py-2 text-right font-medium">Spend</th>
                  <th className="py-2 text-right font-medium">Platform Conv.</th>
                  <th className="py-2 text-right font-medium">CRM Leads</th>
                  <th className="py-2 text-right font-medium">CRM Admissions</th>
                  <th className="py-2 text-right font-medium">CPL</th>
                  <th className="py-2 text-right font-medium">CPA</th>
                  <th className="py-2 text-right font-medium">Conv %</th>
                </tr>
              </thead>
              <tbody>
                {data.byPlatform.map((p) => (
                  <tr key={p.platform} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 font-semibold text-slate-900">{p.platform}</td>
                    <td className="py-2 text-right"><CurrencyText value={p.spendInr} /></td>
                    <td className="py-2 text-right">{p.platformReportedConversions}</td>
                    <td className="py-2 text-right font-medium">{p.leads}</td>
                    <td className="py-2 text-right font-semibold text-emerald-700">{p.crmAdmissions}</td>
                    <td className="py-2 text-right">{fmtMaybeCurrency(p.cplInr)}</td>
                    <td className="py-2 text-right">{fmtMaybeCurrency(p.cpaInr)}</td>
                    <td className="py-2 text-right">{p.conversionRatePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Campaign Performance Table */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Campaign-Level Performance &amp; ROAS</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {data.campaigns.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">No campaigns found matching your filters.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-medium">Campaign</th>
                  <th className="py-2 font-medium">Source Metric</th>
                  <th className="py-2 text-right font-medium">Spend</th>
                  <th className="py-2 text-right font-medium">Platform Conv.</th>
                  <th className="py-2 text-right font-medium">CRM Leads</th>
                  <th className="py-2 text-right font-medium">CRM Adm.</th>
                  <th className="py-2 text-right font-medium">CPL</th>
                  <th className="py-2 text-right font-medium">CPA</th>
                  <th className="py-2 text-right font-medium">Verified Rev.</th>
                  <th className="py-2 text-right font-medium">ROAS</th>
                </tr>
              </thead>
              <tbody>
                {data.campaigns.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-2">
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{c.platform}</div>
                    </td>
                    <td className="py-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px]">{c.metricSource}</span>
                    </td>
                    <td className="py-2 text-right"><CurrencyText value={c.spendInr} /></td>
                    <td className="py-2 text-right">{c.platformConversions}</td>
                    <td className="py-2 text-right">{c.leads}</td>
                    <td className="py-2 text-right font-semibold text-emerald-700">{c.crmAdmissions}</td>
                    <td className="py-2 text-right">{fmtMaybeCurrency(c.cplInr)}</td>
                    <td className="py-2 text-right">{fmtMaybeCurrency(c.cpaInr)}</td>
                    <td className="py-2 text-right">{fmtMaybeCurrency(c.verifiedRevenueInr)}</td>
                    <td className="py-2 text-right font-semibold">
                      {c.roas !== null ? `${c.roas}x` : <span className="font-normal text-slate-400">Data Unavailable</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Preserved Attribution & UTM Ledger */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">
            First-Touch Attribution, UTMs, Landing Page &amp; Referrer Breakdown
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {data.attribution.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">No UTM or landing-page attribution records in range.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-medium">Initial Source</th>
                  <th className="py-2 font-medium">Initial Campaign</th>
                  <th className="py-2 font-medium">UTM Source / Medium / Campaign</th>
                  <th className="py-2 font-medium">Landing Page</th>
                  <th className="py-2 font-medium">Referrer</th>
                  <th className="py-2 text-right font-medium">Leads</th>
                  <th className="py-2 text-right font-medium">Admissions</th>
                </tr>
              </thead>
              <tbody>
                {data.attribution.map((a, idx) => (
                  <tr key={`${a.initialSource}-${a.utmCampaign}-${idx}`} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 font-medium text-slate-900">{a.initialSource}</td>
                    <td className="py-2 text-slate-700">{a.initialCampaign}</td>
                    <td className="py-2 font-mono text-[11px] text-slate-600">
                      {a.utmSource} / {a.utmMedium} / {a.utmCampaign}
                    </td>
                    <td className="max-w-[180px] truncate py-2 text-slate-600">{a.landingPage}</td>
                    <td className="max-w-[160px] truncate py-2 text-slate-600">{a.referrer}</td>
                    <td className="py-2 text-right font-medium">{a.leads}</td>
                    <td className="py-2 text-right font-semibold text-emerald-700">{a.crmAdmissions}</td>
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
