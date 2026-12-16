import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import type { CampaignFilterInput } from "./schemas";

export interface CampaignMetricRow {
  id: string;
  name: string;
  platform: string;
  channel: string;
  external_campaign_id: string | null;
  adset_name: string | null;
  external_adset_id: string | null;
  ad_name: string | null;
  external_ad_id: string | null;
  budget_inr: number;
  spend_inr: number;
  start_date: string;
  end_date: string | null;
  status: string;
  sync_source: string;
  last_synced_at: string | null;
  leads_generated: number;
  admissions_count: number;
  cost_per_lead_inr: number;
  cost_per_admission_inr: number;
  conversion_rate_pct: number;
}

/** Query campaign performance metrics from public.campaign_metrics_v (SECURITY INVOKER). */
export async function listCampaignMetrics(filter: CampaignFilterInput) {
  await requireAnyPermission(["crm.campaigns.view", "crm:read"]);
  const supabase = await createClient();

  let query = supabase
    .from("campaign_metrics_v")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false });

  if (filter.search) {
    const term = sanitizePostgrestSearch(filter.search);
    if (term) {
      query = query.or(
        `name.ilike.%${term}%,external_campaign_id.ilike.%${term}%,adset_name.ilike.%${term}%,ad_name.ilike.%${term}%`
      );
    }
  }
  if (filter.platform !== "all") {
    query = query.eq("platform", filter.platform);
  }
  if (filter.status !== "all") {
    query = query.eq("status", filter.status);
  }

  const from = (filter.page - 1) * filter.pageSize;
  const to = from + filter.pageSize - 1;
  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw new Error(`Failed to load campaigns: ${error.message}`);
  }

  const rows: CampaignMetricRow[] = (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    platform: r.platform,
    channel: r.channel,
    external_campaign_id: r.external_campaign_id,
    adset_name: r.adset_name,
    external_adset_id: r.external_adset_id,
    ad_name: r.ad_name,
    external_ad_id: r.external_ad_id,
    budget_inr: Number(r.budget_inr ?? 0),
    spend_inr: Number(r.spend_inr ?? 0),
    start_date: r.start_date,
    end_date: r.end_date,
    status: r.status,
    sync_source: r.sync_source,
    last_synced_at: r.last_synced_at,
    leads_generated: Number(r.leads_generated ?? 0),
    admissions_count: Number(r.admissions_count ?? 0),
    cost_per_lead_inr: Number(r.cost_per_lead_inr ?? 0),
    cost_per_admission_inr: Number(r.cost_per_admission_inr ?? 0),
    conversion_rate_pct: Number(r.conversion_rate_pct ?? 0),
  }));

  const totals = rows.reduce(
    (acc, r) => {
      acc.totalBudgetInr += r.budget_inr;
      acc.totalSpendInr += r.spend_inr;
      acc.totalLeads += r.leads_generated;
      acc.totalAdmissions += r.admissions_count;
      return acc;
    },
    { totalBudgetInr: 0, totalSpendInr: 0, totalLeads: 0, totalAdmissions: 0 }
  );

  return {
    rows,
    totalCount: count ?? 0,
    totals,
  };
}
