"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Download, Plus, RefreshCw } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { MarketingNavTabs } from "@/components/marketing/MarketingNavTabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import {
  saveMarketingCampaignAction,
  syncProviderCampaignsAction,
} from "@/modules/marketing/actions";
import type { CampaignPerformanceRow } from "@/modules/marketing/queries";

interface CampaignsAnalyticsProps {
  mode: "campaigns" | "analytics";
  rows: CampaignPerformanceRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  courses: Array<{ id: string; title: string }>;
  branches: Array<{ id: string; name: string }>;
  platformComparison: Array<{
    platform: string;
    campaigns: number;
    spend: number;
    impressions: number;
    clicks: number;
    leads: number;
    admissions: number;
    cpl: number;
    conversionRate: number;
    verifiedRevenue: number;
  }>;
  coursePerformance: Array<{
    course: string;
    spend: number;
    leads: number;
    admissions: number;
    verifiedRevenue: number;
  }>;
  dailyMetrics: Array<Record<string, unknown>>;
  initialSearch: string;
  initialPlatform: string;
  canManage: boolean;
}

export function CampaignsAnalyticsClient({
  mode,
  rows,
  totalCount,
  page,
  pageSize,
  courses,
  branches,
  platformComparison,
  coursePerformance,
  dailyMetrics,
  initialSearch,
  initialPlatform,
  canManage,
}: CampaignsAnalyticsProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState(initialSearch);
  const [platform, setPlatform] = React.useState(initialPlatform);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [syncing, setSyncing] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok: boolean; text: string } | null>(null);

  // Campaign create/edit form
  const [editId, setEditId] = React.useState<string | undefined>(undefined);
  const [name, setName] = React.useState("");
  const [campPlatform, setCampPlatform] = React.useState("meta_ads");
  const [extId, setExtId] = React.useState("");
  const [adsetName, setAdsetName] = React.useState("");
  const [adName, setAdName] = React.useState("");
  const [courseId, setCourseId] = React.useState("");
  const [branchId, setBranchId] = React.useState("");
  const [budgetInr, setBudgetInr] = React.useState("0");
  const [spendInr, setSpendInr] = React.useState("0");
  const [impressions, setImpressions] = React.useState("0");
  const [clicks, setClicks] = React.useState("0");
  const [startDate, setStartDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = React.useState("active");

  const openCreateModal = () => {
    setEditId(undefined);
    setName("");
    setCampPlatform("meta_ads");
    setExtId("");
    setAdsetName("");
    setAdName("");
    setCourseId("");
    setBranchId("");
    setBudgetInr("0");
    setSpendInr("0");
    setImpressions("0");
    setClicks("0");
    setStartDate(new Date().toISOString().slice(0, 10));
    setStatus("active");
    setModalOpen(true);
  };

  const openEditModal = (row: CampaignPerformanceRow) => {
    setEditId(row.id);
    setName(row.name);
    setCampPlatform(row.platform);
    setExtId(row.external_campaign_id ?? "");
    setAdsetName(row.adset_name ?? "");
    setAdName(row.ad_name ?? "");
    setCourseId(row.course_id ?? "");
    setBranchId(row.branch_id ?? "");
    setBudgetInr(String(row.budget_inr));
    setSpendInr(String(row.spend_inr));
    setImpressions(String(row.impressions));
    setClicks(String(row.clicks));
    setStartDate(row.start_date);
    setStatus(row.status);
    setModalOpen(true);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveMarketingCampaignAction({
      id: editId,
      name,
      platform: campPlatform,
      externalCampaignId: extId,
      adsetName,
      adName,
      courseId: courseId || null,
      branchId: branchId || null,
      budgetInr: Number(budgetInr),
      spendInr: Number(spendInr),
      impressions: Number(impressions),
      clicks: Number(clicks),
      startDate,
      status,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setModalOpen(false);
    setFeedback({ ok: true, text: `Campaign "${name}" saved successfully.` });
    router.refresh();
  };

  const handleSync = async (provider: "meta" | "google_ads") => {
    setSyncing(true);
    setFeedback(null);
    const res = await syncProviderCampaignsAction(provider);
    setSyncing(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setFeedback({ ok: true, text: `[${res.data.mode}] ${res.data.message}` });
    router.refresh();
  };

  const applyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (search.trim()) qs.set("search", search.trim());
    if (platform !== "all") qs.set("platform", platform);
    router.push(`/marketing/campaigns?${qs.toString()}`);
  };

  const columns: DataTableColumn<CampaignPerformanceRow>[] = [
    {
      key: "name",
      header: "Campaign",
      cell: (r) => (
        <div>
          <div className="font-semibold text-slate-900">{r.name}</div>
          <div className="text-[11px] text-slate-500">
            {r.platform} {r.external_campaign_id ? `· ID: ${r.external_campaign_id}` : ""}
            {r.course_title ? ` · ${r.course_title}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "metric_source",
      header: "Data Source",
      cell: (r) => (
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          {r.metric_source === "manual" ? "Manual Entry" : r.metric_source}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: "spend_inr",
      header: "Spend",
      align: "right",
      cell: (r) => <CurrencyText value={r.spend_inr} />,
    },
    {
      key: "leads_generated",
      header: "Leads",
      align: "right",
      cell: (r) => r.leads_generated,
    },
    {
      key: "admissions_count",
      header: "Admissions",
      align: "right",
      cell: (r) => `${r.admissions_count} (${r.conversion_rate_pct}%)`,
    },
    {
      key: "cost_per_lead_inr",
      header: "CPL",
      align: "right",
      cell: (r) => <CurrencyText value={r.cost_per_lead_inr} />,
    },
    {
      key: "verified_revenue_inr",
      header: "Verified Revenue",
      align: "right",
      cell: (r) => <CurrencyText value={r.verified_revenue_inr} />,
    },
    {
      key: "actions",
      header: "Action",
      align: "right",
      cell: (r) =>
        canManage ? (
          <Button variant="outline" size="sm" onClick={() => openEditModal(r)}>
            Edit
          </Button>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={mode === "analytics" ? "Campaign Performance Analytics" : "Marketing Campaigns"}
        description="Unified Meta Ads, Google Ads & Website campaign metrics with Finance-verified enrollment revenue."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => triggerDownload("/api/exports/marketing_campaigns?format=xlsx")}
            >
              <Download className="h-4 w-4" />
              Export XLSX
            </Button>
            {canManage ? (
              <>
                <Button variant="outline" size="sm" disabled={syncing} onClick={() => handleSync("meta")}>
                  <RefreshCw className="h-4 w-4" />
                  Sync Meta
                </Button>
                <Button variant="outline" size="sm" disabled={syncing} onClick={() => handleSync("google_ads")}>
                  <RefreshCw className="h-4 w-4" />
                  Sync Google
                </Button>
                <Button size="sm" onClick={openCreateModal}>
                  <Plus className="h-4 w-4" />
                  New Campaign
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <MarketingNavTabs />

      {feedback ? (
        <div
          className={`mb-4 rounded-lg border px-4 py-3 text-xs font-medium ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {mode === "analytics" ? (
        <div className="mb-6 space-y-6">
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
            Revenue figures shown under <strong>Verified Revenue</strong> are strictly computed from paid, non-void Finance invoices tied to converted students—never estimated or self-reported ad platform values.
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">
                Platform Comparison (Meta vs Google Ads vs Website vs Manual)
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2">Platform</th>
                    <th className="py-2 text-right">Campaigns</th>
                    <th className="py-2 text-right">Spend</th>
                    <th className="py-2 text-right">Clicks</th>
                    <th className="py-2 text-right">Leads</th>
                    <th className="py-2 text-right">Admissions</th>
                    <th className="py-2 text-right">CPL</th>
                    <th className="py-2 text-right">Conv %</th>
                    <th className="py-2 text-right">Verified Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {platformComparison.map((p) => (
                    <tr key={p.platform} className="border-b last:border-0">
                      <td className="py-2 font-semibold text-slate-900">{p.platform}</td>
                      <td className="py-2 text-right">{p.campaigns}</td>
                      <td className="py-2 text-right"><CurrencyText value={p.spend} /></td>
                      <td className="py-2 text-right">{p.clicks}</td>
                      <td className="py-2 text-right font-medium">{p.leads}</td>
                      <td className="py-2 text-right">{p.admissions}</td>
                      <td className="py-2 text-right"><CurrencyText value={p.cpl} /></td>
                      <td className="py-2 text-right">{p.conversionRate}%</td>
                      <td className="py-2 text-right font-semibold text-emerald-700">
                        <CurrencyText value={p.verifiedRevenue} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Course-wise Campaign ROI</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-slate-500">
                      <th className="py-2">Course</th>
                      <th className="py-2 text-right">Spend</th>
                      <th className="py-2 text-right">Leads</th>
                      <th className="py-2 text-right">Admissions</th>
                      <th className="py-2 text-right">Verified Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coursePerformance.length === 0 ? (
                      <tr><td colSpan={5} className="py-3 text-slate-500">No campaign data yet.</td></tr>
                    ) : (
                      coursePerformance.map((cp) => (
                        <tr key={cp.course} className="border-b last:border-0">
                          <td className="py-2 font-medium text-slate-900">{cp.course}</td>
                          <td className="py-2 text-right"><CurrencyText value={cp.spend} /></td>
                          <td className="py-2 text-right">{cp.leads}</td>
                          <td className="py-2 text-right">{cp.admissions}</td>
                          <td className="py-2 text-right"><CurrencyText value={cp.verifiedRevenue} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Date-wise Synchronized Spend</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-slate-500">
                      <th className="py-2">Date</th>
                      <th className="py-2">Platform</th>
                      <th className="py-2">Source</th>
                      <th className="py-2 text-right">Spend</th>
                      <th className="py-2 text-right">Clicks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailyMetrics.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-3 text-slate-500">
                          No daily API performance rows synced yet.
                        </td>
                      </tr>
                    ) : (
                      dailyMetrics.slice(0, 12).map((dm) => (
                        <tr key={String(dm.id)} className="border-b last:border-0">
                          <td className="py-2">{String(dm.metric_date)}</td>
                          <td className="py-2">{String(dm.platform)}</td>
                          <td className="py-2">{String(dm.metric_source)}</td>
                          <td className="py-2 text-right"><CurrencyText value={Number(dm.spend_inr ?? 0)} /></td>
                          <td className="py-2 text-right">{Number(dm.clicks ?? 0)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      <form onSubmit={applyFilters} className="mb-4 flex flex-wrap gap-2">
        <Input
          placeholder="Search campaign name, ID or course..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-64"
        />
        <select
          value={platform}
          onChange={(e) => setPlatform(e.target.value)}
          className="h-9 w-44 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
        >
          <option value="all">All Platforms</option>
          <option value="meta_ads">Meta Ads</option>
          <option value="google_ads">Google Ads</option>
          <option value="website">Website</option>
          <option value="organic">Organic</option>
          <option value="manual">Manual</option>
        </select>
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      <DataTable
        caption="Marketing Campaigns Performance"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(next) => {
          const qs = new URLSearchParams();
          if (search) qs.set("search", search);
          if (platform !== "all") qs.set("platform", platform);
          qs.set("page", String(next));
          router.push(`/marketing/campaigns?${qs.toString()}`);
        }}
        emptyMessage="No campaigns found matching your filters."
      />

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editId ? "Edit Marketing Campaign" : "Create Marketing Campaign"}
        description="Campaign metrics recorded manually are clearly marked as Manual Entry until API sync."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveCampaign} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Campaign Name *</label>
              <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Dec Full Stack Meta Leads" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Platform *</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={campPlatform}
                onChange={(e) => setCampPlatform(e.target.value)}
              >
                <option value="meta_ads">Meta Ads</option>
                <option value="google_ads">Google Ads</option>
                <option value="website">Website</option>
                <option value="organic">Organic</option>
                <option value="manual">Manual</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">External Campaign ID</label>
              <Input value={extId} onChange={(e) => setExtId(e.target.value)} placeholder="120201..." />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="active">Active</option>
                <option value="planned">Planned</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Linked Course</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
              >
                <option value="">All Courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Branch</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Budget (INR)</label>
              <Input type="number" min="0" step="0.01" value={budgetInr} onChange={(e) => setBudgetInr(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Spend (INR)</label>
              <Input type="number" min="0" step="0.01" value={spendInr} onChange={(e) => setSpendInr(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Impressions</label>
              <Input type="number" min="0" value={impressions} onChange={(e) => setImpressions(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Clicks</label>
              <Input type="number" min="0" value={clicks} onChange={(e) => setClicks(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Start Date *</label>
              <Input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Ad Set / Ad Group</label>
              <Input value={adsetName} onChange={(e) => setAdsetName(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Campaign"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
