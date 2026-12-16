"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  Download,
  Megaphone,
  Plug,
  TrendingUp,
  UserPlus,
  Workflow,
} from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { MarketingNavTabs } from "@/components/marketing/MarketingNavTabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import type {
  DateFilterPreset,
  MarketingIntegrationPublic,
} from "@/modules/marketing/queries";

interface DashboardProps {
  range: { preset: DateFilterPreset; fromDate: string; toDate: string };
  kpis: {
    totalMarketingLeads: number;
    convertedRegistrations: number;
    conversionRatePct: number;
    totalSpendInr: number;
    cplInr: number;
    activeCampaigns: number;
    pausedCampaigns: number;
    failedWorkflows: number;
    succeededExecutions: number;
    totalExecutions: number;
  };
  leadsBySource: Array<{ label: string; count: number }>;
  leadsByCampaign: Array<{ label: string; count: number }>;
  leadsByCourse: Array<{ label: string; count: number }>;
  topCampaigns: Array<{
    id: string;
    name: string;
    platform: string;
    status: string;
    spendInr: number;
    leads: number;
    admissions: number;
    cplInr: number;
    metricSource: string;
  }>;
  recentCaptures: Array<{
    id: string;
    leadCode: string;
    fullName: string;
    source: string;
    course: string;
    stage: string;
    createdAt: string;
  }>;
  integrations: MarketingIntegrationPublic[];
}

const PRESETS: Array<{ key: DateFilterPreset; label: string }> = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last_7_days", label: "Last 7 Days" },
  { key: "last_30_days", label: "Last 30 Days" },
  { key: "this_month", label: "This Month" },
];

export function MarketingDashboardClient({
  range,
  kpis,
  leadsBySource,
  leadsByCampaign,
  leadsByCourse,
  topCampaigns,
  recentCaptures,
  integrations,
}: DashboardProps) {
  const router = useRouter();
  const [customFrom, setCustomFrom] = React.useState(range.fromDate);
  const [customTo, setCustomTo] = React.useState(range.toDate);

  const applyPreset = (preset: DateFilterPreset) => {
    router.push(`/marketing?preset=${preset}`);
  };

  const applyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    if (customFrom && customTo) {
      router.push(`/marketing?preset=custom&from=${customFrom}&to=${customTo}`);
    }
  };

  return (
    <div>
      <PageHeader
        title="Marketing Automation Dashboard"
        description={`CRM lead capture, campaign ROI & workflow telemetry (${range.fromDate} to ${range.toDate} IST)`}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => triggerDownload("/api/exports/marketing_leads_attribution?format=xlsx")}
            >
              <Download className="h-4 w-4" />
              Export Attribution
            </Button>
            <Link href="/marketing/integrations">
              <Button size="sm">
                <Plug className="h-4 w-4" />
                Manage Integrations
              </Button>
            </Link>
          </>
        }
      />

      <MarketingNavTabs />

      {/* IST Date Filters */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <Button
              key={p.key}
              variant={range.preset === p.key ? "default" : "outline"}
              size="sm"
              onClick={() => applyPreset(p.key)}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <form onSubmit={applyCustomRange} className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            aria-label="From date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="h-8 w-36 text-xs"
          />
          <span className="text-xs text-slate-400">to</span>
          <Input
            type="date"
            aria-label="To date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="h-8 w-36 text-xs"
          />
          <Button type="submit" variant="outline" size="sm">
            Apply
          </Button>
        </form>
      </div>

      {/* KPI Row */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-xs font-medium text-slate-500">
              Total Marketing Leads
              <UserPlus className="h-4 w-4 text-indigo-600" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">{kpis.totalMarketingLeads}</div>
            <p className="mt-1 text-xs text-slate-500">
              {kpis.convertedRegistrations} enrolled ({kpis.conversionRatePct}%)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-xs font-medium text-slate-500">
              Total Ad Spend &amp; CPL
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              <CurrencyText value={kpis.totalSpendInr} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Avg Cost / Lead: <CurrencyText value={kpis.cplInr} />
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-xs font-medium text-slate-500">
              Campaign Health
              <Megaphone className="h-4 w-4 text-sky-600" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              {kpis.activeCampaigns} Active
            </div>
            <p className="mt-1 text-xs text-slate-500">{kpis.pausedCampaigns} paused campaigns</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-xs font-medium text-slate-500">
              Automation Workflows
              {kpis.failedWorkflows > 0 ? (
                <AlertCircle className="h-4 w-4 text-rose-600" />
              ) : (
                <Workflow className="h-4 w-4 text-emerald-600" />
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              {kpis.succeededExecutions} / {kpis.totalExecutions}
            </div>
            <p
              className={`mt-1 text-xs ${
                kpis.failedWorkflows > 0 ? "font-medium text-rose-600" : "text-slate-500"
              }`}
            >
              {kpis.failedWorkflows} failed workflows / events
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Integration Status Bar */}
      <Card className="mb-6">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-slate-900">
            Integration Channels Health
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {integrations.map((item) => {
              const slug = item.provider === "google_ads" ? "google" : item.provider;
              return (
                <Link
                  key={item.id}
                  href={`/marketing/integrations/${slug}`}
                  className="flex flex-col justify-between rounded-lg border border-slate-200 p-3 transition-colors hover:border-indigo-300 hover:bg-slate-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">{item.display_name}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="mt-2 text-[11px] text-slate-500">
                    {item.secret_masked ? `Key: ${item.secret_masked}` : "No credentials saved"}
                  </div>
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Breakdowns: Source, Campaign, Course */}
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Leads by Initial Source</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {leadsBySource.length === 0 ? (
              <p className="text-xs text-slate-500">No leads captured in selected period.</p>
            ) : (
              leadsBySource.map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">{row.label}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-900">
                    {row.count}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Leads by Campaign</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {leadsByCampaign.length === 0 ? (
              <p className="text-xs text-slate-500">No campaign-attributed leads yet.</p>
            ) : (
              leadsByCampaign.map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs">
                  <span className="truncate pr-2 font-medium text-slate-700">{row.label}</span>
                  <span className="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                    {row.count}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Leads by Interested Course</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {leadsByCourse.length === 0 ? (
              <p className="text-xs text-slate-500">No course enquiries in selected period.</p>
            ) : (
              leadsByCourse.map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs">
                  <span className="truncate pr-2 font-medium text-slate-700">{row.label}</span>
                  <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                    {row.count}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom: Top Campaigns & Recent Capture Activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-semibold">Campaign Performance</CardTitle>
            <Link href="/marketing/campaigns" className="text-xs font-medium text-indigo-600 hover:underline">
              View All
            </Link>
          </CardHeader>
          <CardContent>
            {topCampaigns.length === 0 ? (
              <p className="text-xs text-slate-500">No marketing campaigns recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 font-medium">Campaign</th>
                      <th className="py-2 font-medium">Platform</th>
                      <th className="py-2 text-right font-medium">Spend</th>
                      <th className="py-2 text-right font-medium">Leads</th>
                      <th className="py-2 text-right font-medium">CPL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topCampaigns.map((c) => (
                      <tr key={c.id} className="border-b border-slate-100">
                        <td className="py-2 font-medium text-slate-900">{c.name}</td>
                        <td className="py-2 text-slate-600">{c.platform}</td>
                        <td className="py-2 text-right">
                          <CurrencyText value={c.spendInr} />
                        </td>
                        <td className="py-2 text-right font-medium">{c.leads}</td>
                        <td className="py-2 text-right">
                          <CurrencyText value={c.cplInr} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Activity className="h-4 w-4 text-indigo-600" />
              Recent Lead Capture Activity
            </CardTitle>
            <Link href="/crm" className="text-xs font-medium text-indigo-600 hover:underline">
              Open CRM
            </Link>
          </CardHeader>
          <CardContent>
            {recentCaptures.length === 0 ? (
              <p className="text-xs text-slate-500">No lead capture events in selected period.</p>
            ) : (
              <div className="space-y-2">
                {recentCaptures.map((lead) => (
                  <div
                    key={lead.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs"
                  >
                    <div>
                      <Link
                        href={`/crm/leads/${lead.id}`}
                        className="font-semibold text-slate-900 hover:text-indigo-600"
                      >
                        {lead.fullName}
                      </Link>
                      <div className="text-[11px] text-slate-500">
                        {lead.leadCode} · {lead.source} · {lead.course}
                      </div>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={lead.stage} />
                      <div className="mt-1 text-[10px] text-slate-400">
                        <DateTimeText value={lead.createdAt} mode="datetime" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
