import { createClient } from "@/lib/supabase/server";

export type DateFilterPreset =
  | "today"
  | "yesterday"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "custom";

export interface MarketingIntegrationPublic {
  id: string;
  provider: "meta" | "google_ads" | "website" | "n8n" | "whatsapp";
  display_name: string;
  status: "disconnected" | "connected" | "error" | "token_expiring";
  config: Record<string, unknown>;
  secret_masked: string | null;
  token_expires_at: string | null;
  last_sync_at: string | null;
  last_sync_status: string | null;
  last_error: string | null;
  updated_at: string;
}

export interface CampaignPerformanceRow {
  id: string;
  name: string;
  platform: string;
  channel: string;
  external_campaign_id: string | null;
  adset_name: string | null;
  ad_name: string | null;
  course_id: string | null;
  course_title: string | null;
  branch_id: string | null;
  branch_name: string | null;
  budget_inr: number;
  spend_inr: number;
  impressions: number;
  reach: number;
  clicks: number;
  start_date: string;
  end_date: string | null;
  status: string;
  sync_source: string;
  metric_source: string;
  last_synced_at: string | null;
  leads_generated: number;
  admissions_count: number;
  cost_per_lead_inr: number;
  cost_per_registration_inr: number;
  conversion_rate_pct: number;
  verified_revenue_inr: number;
}

const INTEGRATION_PUBLIC_COLUMNS =
  "id, provider, display_name, status, config, secret_masked, token_expires_at, last_sync_at, last_sync_status, last_error, updated_at";

/** Resolve IST (+05:30) UTC ISO boundaries for dashboard date filter presets. */
export function resolveISTDateRange(params: {
  preset?: string;
  from?: string;
  to?: string;
}): {
  preset: DateFilterPreset;
  fromDate: string;
  toDate: string;
  startIso: string;
  endIso: string;
} {
  const istNow = new Date(Date.now() + 5.5 * 3600_000);
  const todayStr = istNow.toISOString().slice(0, 10);

  const shiftDays = (days: number) => {
    const d = new Date(istNow.getTime() + days * 86400_000);
    return d.toISOString().slice(0, 10);
  };

  const presetRaw = (params.preset ?? "last_30_days") as DateFilterPreset;
  let fromDate = shiftDays(-29);
  let toDate = todayStr;

  if (presetRaw === "today") {
    fromDate = todayStr;
    toDate = todayStr;
  } else if (presetRaw === "yesterday") {
    fromDate = shiftDays(-1);
    toDate = shiftDays(-1);
  } else if (presetRaw === "last_7_days") {
    fromDate = shiftDays(-6);
    toDate = todayStr;
  } else if (presetRaw === "this_month") {
    fromDate = `${todayStr.slice(0, 7)}-01`;
    toDate = todayStr;
  } else if (presetRaw === "custom" && params.from && params.to) {
    fromDate = params.from;
    toDate = params.to;
  }

  return {
    preset: presetRaw,
    fromDate,
    toDate,
    startIso: `${fromDate}T00:00:00+05:30`,
    endIso: `${toDate}T23:59:59+05:30`,
  };
}

export async function getMarketingDashboardData(filters: {
  preset?: string;
  from?: string;
  to?: string;
}) {
  const supabase = await createClient();
  const range = resolveISTDateRange(filters);

  const [
    leadsRes,
    campaignsRes,
    dailyMetricsRes,
    integrationsRes,
    failedWebhooksRes,
    execStatsRes,
    coursesRes,
    sourcesRes,
  ] = await Promise.all([
    supabase
      .from("leads")
      .select(
        "id, lead_code, full_name, source, source_id, initial_source_id, campaign_id, initial_campaign_id, interested_course_id, stage, converted_student_id, created_at"
      )
      .eq("is_archived", false)
      .gte("created_at", range.startIso)
      .lte("created_at", range.endIso)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("marketing_campaign_performance_v").select("*"),
    supabase
      .from("marketing_campaign_daily_metrics")
      .select("campaign_id, spend_inr")
      .gte("metric_date", range.fromDate)
      .lte("metric_date", range.toDate),
    supabase.from("marketing_integrations").select(INTEGRATION_PUBLIC_COLUMNS).order("provider"),
    supabase
      .from("marketing_webhook_events")
      .select("id, provider, event_type, error_message, received_at", { count: "exact" })
      .in("status", ["failed", "retrying"])
      .order("received_at", { ascending: false })
      .limit(10),
    supabase
      .from("marketing_automation_executions")
      .select("id, status, trigger_event, action_summary, error_message, executed_at")
      .gte("executed_at", range.startIso)
      .lte("executed_at", range.endIso)
      .order("executed_at", { ascending: false })
      .limit(500),
    supabase.from("courses").select("id, title"),
    supabase.from("lead_sources").select("id, slug, name"),
  ]);

  const leads = leadsRes.data ?? [];
  const campaigns = (campaignsRes.data ?? []) as Array<Record<string, unknown>>;
  const dailyMetrics = dailyMetricsRes.data ?? [];
  const integrations = (integrationsRes.data ?? []) as MarketingIntegrationPublic[];
  const execRows = execStatsRes.data ?? [];
  const courseMap = new Map((coursesRes.data ?? []).map((c) => [c.id as string, c.title as string]));
  const sourceMap = new Map(
    (sourcesRes.data ?? []).map((s) => [s.id as string, s.name as string])
  );
  const campaignNameMap = new Map(
    campaigns.map((c) => [c.id as string, c.name as string])
  );

  // Use daily spend if available within window, fallback to active campaign spend totals when viewing broad range
  const dailySpendTotal = dailyMetrics.reduce((acc, m) => acc + Number(m.spend_inr ?? 0), 0);
  const campaignSpendTotal = campaigns.reduce((acc, c) => acc + Number(c.spend_inr ?? 0), 0);
  const totalSpendInr = dailySpendTotal > 0 ? dailySpendTotal : campaignSpendTotal;

  const totalLeads = leads.length;
  const convertedLeads = leads.filter((l) => Boolean(l.converted_student_id)).length;
  const cplInr = totalLeads > 0 ? Math.round((totalSpendInr / totalLeads) * 100) / 100 : 0;
  const conversionRatePct =
    totalLeads > 0 ? Math.round((convertedLeads * 10000) / totalLeads) / 100 : 0;

  const bySourceCounts = new Map<string, number>();
  const byCampaignCounts = new Map<string, number>();
  const byCourseCounts = new Map<string, number>();

  for (const lead of leads) {
    const srcName =
      (lead.initial_source_id && sourceMap.get(lead.initial_source_id as string)) ||
      String(lead.source ?? "other");
    bySourceCounts.set(srcName, (bySourceCounts.get(srcName) ?? 0) + 1);

    const cid = (lead.initial_campaign_id ?? lead.campaign_id) as string | null;
    const campLabel = (cid && campaignNameMap.get(cid)) || "Unattributed / Direct";
    byCampaignCounts.set(campLabel, (byCampaignCounts.get(campLabel) ?? 0) + 1);

    const courseLabel =
      (lead.interested_course_id && courseMap.get(lead.interested_course_id as string)) ||
      "Unspecified Course";
    byCourseCounts.set(courseLabel, (byCourseCounts.get(courseLabel) ?? 0) + 1);
  }

  const failedExecutions = execRows.filter((e) => e.status === "failed").length;
  const succeededExecutions = execRows.filter((e) => e.status === "succeeded").length;

  return {
    range,
    kpis: {
      totalMarketingLeads: totalLeads,
      convertedRegistrations: convertedLeads,
      conversionRatePct,
      totalSpendInr,
      cplInr,
      activeCampaigns: campaigns.filter((c) => c.status === "active").length,
      pausedCampaigns: campaigns.filter((c) => c.status === "paused").length,
      failedWorkflows: failedExecutions + (failedWebhooksRes.count ?? 0),
      succeededExecutions,
      totalExecutions: execRows.length,
    },
    leadsBySource: Array.from(bySourceCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count),
    leadsByCampaign: Array.from(byCampaignCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    leadsByCourse: Array.from(byCourseCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    topCampaigns: campaigns.slice(0, 6).map((c) => ({
      id: c.id as string,
      name: c.name as string,
      platform: c.platform as string,
      status: c.status as string,
      spendInr: Number(c.spend_inr ?? 0),
      leads: Number(c.leads_generated ?? 0),
      admissions: Number(c.admissions_count ?? 0),
      cplInr: Number(c.cost_per_lead_inr ?? 0),
      metricSource: c.metric_source as string,
    })),
    recentCaptures: leads.slice(0, 10).map((l) => ({
      id: l.id as string,
      leadCode: l.lead_code as string,
      fullName: l.full_name as string,
      source:
        (l.initial_source_id && sourceMap.get(l.initial_source_id as string)) ||
        String(l.source ?? "other"),
      course:
        (l.interested_course_id && courseMap.get(l.interested_course_id as string)) || "—",
      stage: l.stage as string,
      createdAt: l.created_at as string,
    })),
    integrations,
    failedWebhooks: failedWebhooksRes.data ?? [],
  };
}

export async function listMarketingIntegrations() {
  const supabase = await createClient();
  const [{ data: integrations }, { data: branches }] = await Promise.all([
    supabase.from("marketing_integrations").select(INTEGRATION_PUBLIC_COLUMNS).order("provider"),
    supabase.from("branches").select("id, name").eq("is_active", true).order("name"),
  ]);

  return {
    integrations: (integrations ?? []) as MarketingIntegrationPublic[],
    branches: branches ?? [],
  };
}

export async function getIntegrationDetail(
  provider: "meta" | "google_ads" | "website" | "n8n" | "whatsapp"
) {
  const supabase = await createClient();
  const [{ data: integration }, { data: branches }, { data: webhookEvents }] = await Promise.all([
    supabase
      .from("marketing_integrations")
      .select(INTEGRATION_PUBLIC_COLUMNS)
      .eq("provider", provider)
      .single(),
    supabase.from("branches").select("id, name").eq("is_active", true).order("name"),
    supabase
      .from("marketing_webhook_events")
      .select("id, provider, event_type, status, attempts, error_message, lead_id, received_at, processed_at")
      .eq("provider", provider)
      .order("received_at", { ascending: false })
      .limit(20),
  ]);

  const extra: {
    subscriptions: Array<Record<string, unknown>>;
    automationLogs: Array<Record<string, unknown>>;
    whatsappTemplates: Array<Record<string, unknown>>;
    whatsappMessages: Array<Record<string, unknown>>;
    leadsForWaTest: Array<{ id: string; lead_code: string; full_name: string; whatsapp_opt_in: boolean }>;
  } = {
    subscriptions: [],
    automationLogs: [],
    whatsappTemplates: [],
    whatsappMessages: [],
    leadsForWaTest: [],
  };

  if (provider === "n8n") {
    const [subsRes, logsRes] = await Promise.all([
      supabase
        .from("webhook_subscriptions")
        .select("id, name, event_name, target_url, is_active, secret_masked, last_triggered_at, created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("automation_logs")
        .select("id, event_name, direction, status_code, success, error_message, attempt_count, retryable, created_at")
        .order("created_at", { ascending: false })
        .limit(25),
    ]);
    extra.subscriptions = subsRes.data ?? [];
    extra.automationLogs = logsRes.data ?? [];
  }

  if (provider === "whatsapp") {
    const [tplRes, msgRes, leadsRes] = await Promise.all([
      supabase.from("whatsapp_templates").select("*").order("template_name"),
      supabase
        .from("whatsapp_messages")
        .select("id, lead_id, recipient_phone_normalized, template_name, status, provider_message_id, error_message, sent_at, delivered_at, read_at, created_at")
        .order("created_at", { ascending: false })
        .limit(25),
      supabase
        .from("leads")
        .select("id, lead_code, full_name, whatsapp_opt_in")
        .eq("is_archived", false)
        .order("created_at", { ascending: false })
        .limit(30),
    ]);
    extra.whatsappTemplates = tplRes.data ?? [];
    extra.whatsappMessages = msgRes.data ?? [];
    extra.leadsForWaTest = (leadsRes.data ?? []) as typeof extra.leadsForWaTest;
  }

  return {
    integration: integration as MarketingIntegrationPublic,
    branches: branches ?? [],
    webhookEvents: webhookEvents ?? [],
    ...extra,
  };
}

export async function listMarketingCampaignsAndAnalytics(filters?: {
  platform?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  const supabase = await createClient();
  const page = Math.max(filters?.page ?? 1, 1);
  const pageSize = Math.min(filters?.pageSize ?? 20, 100);

  const [perfRes, dailyRes, coursesRes, branchesRes] = await Promise.all([
    supabase.from("marketing_campaign_performance_v").select("*").order("created_at", { ascending: false }),
    supabase
      .from("marketing_campaign_daily_metrics")
      .select("id, campaign_id, metric_date, platform, metric_source, spend_inr, impressions, clicks, platform_leads")
      .order("metric_date", { ascending: false })
      .limit(120),
    supabase.from("courses").select("id, title").eq("is_active", true).order("title"),
    supabase.from("branches").select("id, name").eq("is_active", true).order("name"),
  ]);

  const courseMap = new Map((coursesRes.data ?? []).map((c) => [c.id as string, c.title as string]));
  const branchMap = new Map((branchesRes.data ?? []).map((b) => [b.id as string, b.name as string]));

  const allRows: CampaignPerformanceRow[] = (perfRes.data ?? []).map((c) => ({
    id: c.id as string,
    name: c.name as string,
    platform: String(c.platform ?? c.channel ?? "manual"),
    channel: String(c.channel ?? "manual"),
    external_campaign_id: (c.external_campaign_id as string | null) ?? null,
    adset_name: (c.adset_name as string | null) ?? null,
    ad_name: (c.ad_name as string | null) ?? null,
    course_id: (c.course_id as string | null) ?? null,
    course_title: c.course_id ? courseMap.get(c.course_id as string) ?? null : null,
    branch_id: (c.branch_id as string | null) ?? null,
    branch_name: c.branch_id ? branchMap.get(c.branch_id as string) ?? null : null,
    budget_inr: Number(c.budget_inr ?? 0),
    spend_inr: Number(c.spend_inr ?? 0),
    impressions: Number(c.impressions ?? 0),
    reach: Number(c.reach ?? 0),
    clicks: Number(c.clicks ?? 0),
    start_date: String(c.start_date),
    end_date: (c.end_date as string | null) ?? null,
    status: String(c.status),
    sync_source: String(c.sync_source ?? "manual"),
    metric_source: String(c.metric_source ?? "manual"),
    last_synced_at: (c.last_synced_at as string | null) ?? null,
    leads_generated: Number(c.leads_generated ?? 0),
    admissions_count: Number(c.admissions_count ?? 0),
    cost_per_lead_inr: Number(c.cost_per_lead_inr ?? 0),
    cost_per_registration_inr: Number(c.cost_per_registration_inr ?? 0),
    conversion_rate_pct: Number(c.conversion_rate_pct ?? 0),
    verified_revenue_inr: Number(c.verified_revenue_inr ?? 0),
  }));

  const searchLower = filters?.search?.trim().toLowerCase() ?? "";
  const filtered = allRows.filter((row) => {
    if (filters?.platform && filters.platform !== "all" && row.platform !== filters.platform) {
      return false;
    }
    if (
      searchLower &&
      !row.name.toLowerCase().includes(searchLower) &&
      !(row.external_campaign_id ?? "").toLowerCase().includes(searchLower) &&
      !(row.course_title ?? "").toLowerCase().includes(searchLower)
    ) {
      return false;
    }
    return true;
  });

  const start = (page - 1) * pageSize;
  const pagedRows = filtered.slice(start, start + pageSize);

  const summarizePlatform = (plat: string) => {
    const subset = allRows.filter((r) => r.platform === plat);
    const spend = subset.reduce((s, r) => s + r.spend_inr, 0);
    const impressions = subset.reduce((s, r) => s + r.impressions, 0);
    const clicks = subset.reduce((s, r) => s + r.clicks, 0);
    const leads = subset.reduce((s, r) => s + r.leads_generated, 0);
    const admissions = subset.reduce((s, r) => s + r.admissions_count, 0);
    const verifiedRevenue = subset.reduce((s, r) => s + r.verified_revenue_inr, 0);
    return {
      platform: plat,
      campaigns: subset.length,
      spend,
      impressions,
      clicks,
      leads,
      admissions,
      cpl: leads > 0 ? Math.round((spend / leads) * 100) / 100 : 0,
      conversionRate: leads > 0 ? Math.round((admissions * 10000) / leads) / 100 : 0,
      verifiedRevenue,
    };
  };

  // Course-wise performance aggregation
  const byCourseMap = new Map<
    string,
    { course: string; spend: number; leads: number; admissions: number; verifiedRevenue: number }
  >();
  for (const row of allRows) {
    const key = row.course_title ?? "All / General Courses";
    const cur = byCourseMap.get(key) ?? {
      course: key,
      spend: 0,
      leads: 0,
      admissions: 0,
      verifiedRevenue: 0,
    };
    cur.spend += row.spend_inr;
    cur.leads += row.leads_generated;
    cur.admissions += row.admissions_count;
    cur.verifiedRevenue += row.verified_revenue_inr;
    byCourseMap.set(key, cur);
  }

  return {
    rows: pagedRows,
    allRows,
    totalCount: filtered.length,
    page,
    pageSize,
    courses: coursesRes.data ?? [],
    branches: branchesRes.data ?? [],
    platformComparison: [
      summarizePlatform("meta_ads"),
      summarizePlatform("google_ads"),
      summarizePlatform("website"),
      summarizePlatform("organic"),
      summarizePlatform("manual"),
    ],
    coursePerformance: Array.from(byCourseMap.values()).sort((a, b) => b.leads - a.leads),
    dailyMetrics: dailyRes.data ?? [],
  };
}

export async function listAutomationAndRulesData(filters?: {
  status?: string;
  page?: number;
  pageSize?: number;
}) {
  const supabase = await createClient();
  const page = Math.max(filters?.page ?? 1, 1);
  const pageSize = Math.min(filters?.pageSize ?? 25, 100);

  let execQuery = supabase
    .from("marketing_automation_executions")
    .select(
      "id, rule_id, lead_id, trigger_event, idempotency_key, status, attempts, action_summary, error_message, executed_at, last_retried_at",
      { count: "exact" }
    )
    .order("executed_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (filters?.status && filters.status !== "all") {
    execQuery = execQuery.eq("status", filters.status);
  }

  const [assignRulesRes, autoRulesRes, execRes, staffRes, coursesRes, branchesRes] =
    await Promise.all([
      supabase
        .from("marketing_assignment_rules")
        .select("*")
        .order("priority", { ascending: true }),
      supabase
        .from("marketing_automation_rules")
        .select("*")
        .order("created_at", { ascending: true }),
      execQuery,
      supabase
        .from("profiles")
        .select("id, full_name, email, branch_id, is_active")
        .eq("is_active", true)
        .order("full_name"),
      supabase.from("courses").select("id, title").eq("is_active", true).order("title"),
      supabase.from("branches").select("id, name").eq("is_active", true).order("name"),
    ]);

  const ruleMap = new Map(
    (autoRulesRes.data ?? []).map((r) => [r.id as string, r.name as string])
  );
  const leadIds = Array.from(
    new Set((execRes.data ?? []).map((e) => e.lead_id).filter(Boolean) as string[])
  );
  const leadsMap = new Map<string, { lead_code: string; full_name: string }>();
  if (leadIds.length > 0) {
    const { data: leadRows } = await supabase
      .from("leads")
      .select("id, lead_code, full_name")
      .in("id", leadIds);
    for (const l of leadRows ?? []) {
      leadsMap.set(l.id as string, {
        lead_code: l.lead_code as string,
        full_name: l.full_name as string,
      });
    }
  }

  return {
    assignmentRules: assignRulesRes.data ?? [],
    automationRules: autoRulesRes.data ?? [],
    executions: (execRes.data ?? []).map((e) => ({
      ...e,
      rule_name: e.rule_id ? ruleMap.get(e.rule_id as string) ?? "Rule" : "Rule",
      lead_code: e.lead_id ? leadsMap.get(e.lead_id as string)?.lead_code ?? "—" : "—",
      lead_name: e.lead_id ? leadsMap.get(e.lead_id as string)?.full_name ?? "—" : "—",
    })),
    executionsTotalCount: execRes.count ?? 0,
    page,
    pageSize,
    counsellors: staffRes.data ?? [],
    courses: coursesRes.data ?? [],
    branches: branchesRes.data ?? [],
  };
}

export async function listWebhooksAndEventsData(filters?: {
  provider?: string;
  status?: string;
}) {
  const supabase = await createClient();

  let eventsQ = supabase
    .from("marketing_webhook_events")
    .select(
      "id, provider, event_type, idempotency_key, external_event_id, lead_id, status, attempts, max_attempts, error_message, sanitized_payload, received_at, processed_at"
    )
    .order("received_at", { ascending: false })
    .limit(50);

  if (filters?.provider && filters.provider !== "all") {
    eventsQ = eventsQ.eq("provider", filters.provider);
  }
  if (filters?.status && filters.status !== "all") {
    eventsQ = eventsQ.eq("status", filters.status);
  }

  const [subsRes, logsRes, eventsRes] = await Promise.all([
    supabase
      .from("webhook_subscriptions")
      .select("id, name, event_name, target_url, is_active, secret_masked, last_triggered_at, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("automation_logs")
      .select("id, subscription_id, event_name, direction, status_code, success, error_message, attempt_count, retryable, created_at")
      .order("created_at", { ascending: false })
      .limit(40),
    eventsQ,
  ]);

  return {
    subscriptions: subsRes.data ?? [],
    automationLogs: logsRes.data ?? [],
    webhookEvents: eventsRes.data ?? [],
  };
}

export async function listMarketingSettingsData() {
  const supabase = await createClient();
  const [templatesRes, integrationsRes, branchesRes] = await Promise.all([
    supabase.from("whatsapp_templates").select("*").order("template_name"),
    supabase.from("marketing_integrations").select(INTEGRATION_PUBLIC_COLUMNS).order("provider"),
    supabase.from("branches").select("id, name").eq("is_active", true).order("name"),
  ]);

  return {
    templates: templatesRes.data ?? [],
    integrations: (integrationsRes.data ?? []) as MarketingIntegrationPublic[],
    branches: branchesRes.data ?? [],
  };
}

export async function listMarketingAttributionExportRows() {
  const supabase = await createClient();
  const [leadsRes, sourcesRes, campaignsRes, coursesRes] = await Promise.all([
    supabase
      .from("leads")
      .select(
        "id, lead_code, full_name, phone_normalized, source, initial_source_id, initial_campaign_id, utm_source, utm_medium, utm_campaign, interested_course_id, stage, converted_student_id, created_at"
      )
      .eq("is_archived", false)
      .order("created_at", { ascending: false })
      .limit(5000),
    supabase.from("lead_sources").select("id, name"),
    supabase.from("campaigns").select("id, name"),
    supabase.from("courses").select("id, title"),
  ]);

  const srcMap = new Map((sourcesRes.data ?? []).map((s) => [s.id as string, s.name as string]));
  const campMap = new Map((campaignsRes.data ?? []).map((c) => [c.id as string, c.name as string]));
  const courseMap = new Map((coursesRes.data ?? []).map((c) => [c.id as string, c.title as string]));

  return (leadsRes.data ?? []).map((l) => ({
    lead_code: l.lead_code,
    full_name: l.full_name,
    phone_normalized: l.phone_normalized,
    initial_source:
      (l.initial_source_id && srcMap.get(l.initial_source_id as string)) || l.source,
    initial_campaign:
      (l.initial_campaign_id && campMap.get(l.initial_campaign_id as string)) || "Unattributed",
    utm_source: l.utm_source ?? "",
    utm_medium: l.utm_medium ?? "",
    utm_campaign: l.utm_campaign ?? "",
    course:
      (l.interested_course_id && courseMap.get(l.interested_course_id as string)) || "",
    stage: l.stage,
    converted: l.converted_student_id ? "Yes" : "No",
    created_at: l.created_at,
  }));
}
