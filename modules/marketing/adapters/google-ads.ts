import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveServerDbClient } from "@/modules/marketing/db";

export interface GoogleAdsSyncResult {
  mode: "live_api" | "mocked_test" | "disconnected";
  campaignsSynced: number;
  dailyRowsUpserted: number;
  message: string;
}

/**
 * Exchange Google OAuth2 refresh token for a short-lived access token server-side.
 * Never logs OAuth secrets or tokens.
 */
async function exchangeGoogleOAuthToken(params: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<{ accessToken?: string; error?: string }> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    refresh_token: params.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    return { error: json.error_description || json.error || `OAuth HTTP ${res.status}` };
  }
  return { accessToken: json.access_token };
}

/**
 * Official Google Ads API GAQL campaign performance sync adapter.
 * Uses `searchStream` to fetch campaign spend (cost_micros -> INR), clicks, impressions, and conversions.
 * Returns clear disconnected status without fabricating metrics when OAuth credentials are absent.
 */
export async function syncGoogleAdsCampaigns(db?: SupabaseClient): Promise<GoogleAdsSyncResult> {
  const admin = await resolveServerDbClient(db);
  const { data: integration } = await admin
    .from("marketing_integrations")
    .select("config, secrets_payload, status")
    .eq("provider", "google_ads")
    .maybeSingle();

  const config = (integration?.config as Record<string, unknown> | null) ?? {};
  const secrets = (integration?.secrets_payload as Record<string, unknown> | null) ?? {};

  const customerId = String(config.customer_id ?? "").replace(/-/g, "").trim();
  const managerAccountId = String(config.manager_account_id ?? "").replace(/-/g, "").trim();
  const apiVersion = String(config.api_version ?? "v18").trim();
  const developerToken = String(secrets.developer_token ?? "").trim();
  const oauthClientId = String(secrets.oauth_client_id ?? "").trim();
  const oauthClientSecret = String(secrets.oauth_client_secret ?? "").trim();
  const refreshToken = String(secrets.refresh_token ?? "").trim();

  if (!customerId || !developerToken || !oauthClientId || !oauthClientSecret || !refreshToken) {
    return {
      mode: "disconnected",
      campaignsSynced: 0,
      dailyRowsUpserted: 0,
      message:
        "Google Ads OAuth credentials, Customer ID, or Developer Token are not configured. No metrics were fabricated.",
    };
  }

  try {
    const tokenRes = await exchangeGoogleOAuthToken({
      clientId: oauthClientId,
      clientSecret: oauthClientSecret,
      refreshToken,
    });
    if (!tokenRes.accessToken) {
      await admin
        .from("marketing_integrations")
        .update({ last_sync_status: "error", last_error: tokenRes.error ?? "OAuth failure", status: "error" })
        .eq("provider", "google_ads");
      return {
        mode: "live_api",
        campaignsSynced: 0,
        dailyRowsUpserted: 0,
        message: tokenRes.error ?? "OAuth token refresh failed",
      };
    }

    const gaql =
      "SELECT campaign.id, campaign.name, campaign.status, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date DURING LAST_7_DAYS";

    const res = await fetch(
      `https://googleads.googleapis.com/${apiVersion}/customers/${encodeURIComponent(
        customerId
      )}/googleAds:search`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenRes.accessToken}`,
          "developer-token": developerToken,
          ...(managerAccountId ? { "login-customer-id": managerAccountId } : {}),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: gaql }),
        signal: AbortSignal.timeout(10000),
      }
    );

    const json = (await res.json().catch(() => ({}))) as {
      results?: Array<{
        campaign?: { id?: string; name?: string; status?: string };
        segments?: { date?: string };
        metrics?: {
          impressions?: string;
          clicks?: string;
          costMicros?: string;
          conversions?: number;
        };
      }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      const msg = json.error?.message || `Google Ads API HTTP ${res.status}`;
      await admin
        .from("marketing_integrations")
        .update({ last_sync_status: "error", last_error: msg, status: "error" })
        .eq("provider", "google_ads");
      return { mode: "live_api", campaignsSynced: 0, dailyRowsUpserted: 0, message: msg };
    }

    const campaignTotals = new Map<
      string,
      {
        name: string;
        status: string;
        spend: number;
        impressions: number;
        clicks: number;
        conversions: number;
      }
    >();
    const dailyEntries: Array<{
      externalCampaignId: string;
      date: string;
      spend: number;
      impressions: number;
      clicks: number;
      conversions: number;
    }> = [];

    for (const row of json.results ?? []) {
      const extId = row.campaign?.id;
      const name = row.campaign?.name;
      const date = row.segments?.date;
      if (!extId || !name || !date) continue;

      const spend = Number(row.metrics?.costMicros ?? 0) / 1_000_000;
      const impressions = Number(row.metrics?.impressions ?? 0);
      const clicks = Number(row.metrics?.clicks ?? 0);
      const conversions = Math.round(Number(row.metrics?.conversions ?? 0));

      dailyEntries.push({ externalCampaignId: extId, date, spend, impressions, clicks, conversions });
      const prev = campaignTotals.get(extId) ?? {
        name,
        status: row.campaign?.status ?? "ENABLED",
        spend: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
      };
      prev.spend += spend;
      prev.impressions += impressions;
      prev.clicks += clicks;
      prev.conversions += conversions;
      campaignTotals.set(extId, prev);
    }

    const campaignIdMap = new Map<string, string>();
    for (const [extId, agg] of campaignTotals.entries()) {
      const statusNorm =
        agg.status === "ENABLED" ? "active" : agg.status === "PAUSED" ? "paused" : "completed";
      const { data: existing } = await admin
        .from("campaigns")
        .select("id")
        .eq("external_campaign_id", extId)
        .maybeSingle();

      if (existing?.id) {
        await admin
          .from("campaigns")
          .update({
            name: agg.name,
            spend_inr: Math.round(agg.spend * 100) / 100,
            impressions: agg.impressions,
            clicks: agg.clicks,
            external_conversions: agg.conversions,
            status: statusNorm,
            sync_source: "google_ads_api",
            metric_source: "google_ads_api",
            last_synced_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
        campaignIdMap.set(extId, existing.id as string);
      } else {
        const { data: created } = await admin
          .from("campaigns")
          .insert({
            name: agg.name,
            channel: "google_ads",
            platform: "google_ads",
            external_campaign_id: extId,
            spend_inr: Math.round(agg.spend * 100) / 100,
            impressions: agg.impressions,
            clicks: agg.clicks,
            external_conversions: agg.conversions,
            start_date: new Date().toISOString().slice(0, 10),
            status: statusNorm,
            sync_source: "google_ads_api",
            metric_source: "google_ads_api",
            last_synced_at: new Date().toISOString(),
          })
          .select("id")
          .single();
        if (created?.id) campaignIdMap.set(extId, created.id as string);
      }
    }

    let dailyUpserted = 0;
    for (const entry of dailyEntries) {
      const cid = campaignIdMap.get(entry.externalCampaignId);
      if (!cid) continue;
      await admin.from("marketing_campaign_daily_metrics").upsert(
        {
          campaign_id: cid,
          metric_date: entry.date,
          platform: "google_ads",
          metric_source: "google_ads_api",
          spend_inr: Math.round(entry.spend * 100) / 100,
          impressions: entry.impressions,
          clicks: entry.clicks,
          platform_leads: entry.conversions,
        },
        { onConflict: "campaign_id,metric_date,metric_source" }
      );
      dailyUpserted += 1;
    }

    await admin
      .from("marketing_integrations")
      .update({
        status: "connected",
        last_sync_at: new Date().toISOString(),
        last_sync_status: "succeeded",
        last_error: null,
      })
      .eq("provider", "google_ads");

    return {
      mode: "live_api",
      campaignsSynced: campaignIdMap.size,
      dailyRowsUpserted: dailyUpserted,
      message: `Synchronized ${campaignIdMap.size} Google Ads campaigns (${dailyUpserted} daily rows).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Google Ads sync failed";
    await admin
      .from("marketing_integrations")
      .update({ last_sync_status: "error", last_error: msg })
      .eq("provider", "google_ads");
    return { mode: "live_api", campaignsSynced: 0, dailyRowsUpserted: 0, message: msg };
  }
}

export { parseMockedGoogleAdsSyncPayload } from "@/modules/marketing/parsers";
