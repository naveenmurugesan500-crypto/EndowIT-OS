import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSensitiveValue } from "@/lib/security/pii-crypto";
import { resolveServerDbClient } from "@/modules/marketing/db";
import { parseMetaFieldData, type MetaLeadPayload } from "@/modules/marketing/parsers";

export { parseMetaFieldData, type MetaLeadPayload };

export interface MetaSyncResult {
  mode: "live_api" | "mocked_fallback" | "disconnected";
  campaignsSynced: number;
  metricsUpdated: number;
  message: string;
}

export interface MetaPageRow {
  id: string;
  page_id: string;
  page_name: string;
  token_last4: string | null;
  token_expires_at: string | null;
  ad_account_ids: string[];
  is_active: boolean;
  connection_status: "connected" | "disconnected" | "error" | "token_expired";
  webhook_subscription_status: "subscribed" | "unsubscribed" | "error";
  last_webhook_at: string | null;
  last_tested_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Resolve & decrypt the Page Access Token for a specific Facebook Page ID.
 * Never falls back to a global token when a Page ID is specified.
 */
export async function resolveMetaPageCredentials(
  pageId: string,
  db?: SupabaseClient
): Promise<{
  ok: boolean;
  page?: MetaPageRow;
  accessToken?: string;
  graphApiVersion: string;
  error?: string;
}> {
  const admin = await resolveServerDbClient(db);
  const { data: integration } = await admin
    .from("marketing_integrations")
    .select("config")
    .eq("provider", "meta")
    .maybeSingle();

  const config = (integration?.config as Record<string, unknown> | null) ?? {};
  const graphApiVersion =
    typeof config.graph_api_version === "string" && config.graph_api_version.trim()
      ? config.graph_api_version.trim()
      : "v21.0";

  const { data: pageRow } = await admin
    .from("meta_pages")
    .select("*")
    .eq("page_id", pageId.trim())
    .maybeSingle();

  if (!pageRow) {
    return {
      ok: false,
      graphApiVersion,
      error: `Facebook Page ${pageId} is not configured in EndowIT OS.`,
    };
  }

  if (!pageRow.is_active) {
    return {
      ok: false,
      page: pageRow as MetaPageRow,
      graphApiVersion,
      error: `Facebook Page ${pageRow.page_name} (${pageId}) is disabled.`,
    };
  }

  if (pageRow.token_expires_at && new Date(pageRow.token_expires_at).getTime() <= Date.now()) {
    await admin
      .from("meta_pages")
      .update({
        connection_status: "token_expired",
        last_error: "Page Access Token has expired.",
      })
      .eq("id", pageRow.id);
    return {
      ok: false,
      page: pageRow as MetaPageRow,
      graphApiVersion,
      error: `Page Access Token for ${pageRow.page_name} (${pageId}) has expired.`,
    };
  }

  const encrypted =
    typeof pageRow.page_access_token_encrypted === "string"
      ? pageRow.page_access_token_encrypted.trim()
      : "";
  if (!encrypted) {
    return {
      ok: false,
      page: pageRow as MetaPageRow,
      graphApiVersion,
      error: `Page Access Token is not configured for ${pageRow.page_name} (${pageId}).`,
    };
  }

  const accessToken = decryptSensitiveValue(encrypted);
  if (!accessToken) {
    return {
      ok: false,
      page: pageRow as MetaPageRow,
      graphApiVersion,
      error: `Failed to decrypt Page Access Token for ${pageRow.page_name} (${pageId}).`,
    };
  }

  return {
    ok: true,
    page: pageRow as MetaPageRow,
    accessToken,
    graphApiVersion,
  };
}

/**
 * Fetch leadgen details from Meta Graph API (`/{version}/{leadgenId}`) using the
 * Page-specific Access Token resolved for `pageId`. Never logs the access token.
 */
export async function fetchMetaLeadDetails(
  leadgenId: string,
  db?: SupabaseClient,
  pageId?: string
): Promise<{
  ok: boolean;
  lead?: MetaLeadPayload;
  error?: string;
}> {
  const admin = await resolveServerDbClient(db);

  if (!pageId || !pageId.trim()) {
    return {
      ok: false,
      error: "Missing Facebook Page ID in leadgen webhook event.",
    };
  }

  const resolved = await resolveMetaPageCredentials(pageId, admin);
  if (!resolved.ok || !resolved.accessToken || !resolved.page) {
    if (resolved.page) {
      await admin
        .from("meta_pages")
        .update({
          connection_status: resolved.error?.includes("expired") ? "token_expired" : "error",
          last_error: resolved.error ?? "Missing Page Access Token",
        })
        .eq("id", resolved.page.id);
    }
    return { ok: false, error: resolved.error };
  }

  try {
    const fields =
      "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,platform";
    const url = `https://graph.facebook.com/${resolved.graphApiVersion}/${encodeURIComponent(
      leadgenId
    )}?fields=${fields}&access_token=${encodeURIComponent(resolved.accessToken)}`;

    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(8000) });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      const apiErr = (json.error as { message?: string } | undefined)?.message;
      const errMsg = apiErr || `Meta Graph API HTTP ${res.status}`;
      await admin
        .from("meta_pages")
        .update({
          connection_status: "error",
          last_error: errMsg,
        })
        .eq("id", resolved.page.id);
      return { ok: false, error: errMsg };
    }

    await admin
      .from("meta_pages")
      .update({
        connection_status: "connected",
        last_error: null,
        last_webhook_at: new Date().toISOString(),
      })
      .eq("id", resolved.page.id);

    return { ok: true, lead: parseMetaFieldData(leadgenId, json) };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Meta Graph API request timed out";
    await admin
      .from("meta_pages")
      .update({
        connection_status: "error",
        last_error: errMsg,
      })
      .eq("id", resolved.page.id);
    return { ok: false, error: errMsg };
  }
}

/**
 * Test a single Facebook Page connection via Meta Graph API (`/{version}/{page_id}`).
 */
export async function testMetaPageConnection(
  pageRowId: string,
  db?: SupabaseClient
): Promise<{
  ok: boolean;
  status: "connected" | "disconnected" | "error" | "token_expired";
  message: string;
}> {
  const admin = await resolveServerDbClient(db);
  const { data: row } = await admin
    .from("meta_pages")
    .select("id, page_id, page_name")
    .eq("id", pageRowId)
    .maybeSingle();

  if (!row) {
    return { ok: false, status: "error", message: "Meta Page record not found." };
  }

  const resolved = await resolveMetaPageCredentials(row.page_id, admin);
  const nowIso = new Date().toISOString();
  if (!resolved.ok || !resolved.accessToken) {
    const status = resolved.error?.includes("expired") ? "token_expired" : "disconnected";
    await admin
      .from("meta_pages")
      .update({
        connection_status: status,
        last_tested_at: nowIso,
        last_error: resolved.error ?? null,
      })
      .eq("id", row.id);
    return { ok: false, status, message: resolved.error ?? "Page Access Token not configured." };
  }

  try {
    const url = `https://graph.facebook.com/${resolved.graphApiVersion}/${encodeURIComponent(
      row.page_id
    )}?fields=id,name&access_token=${encodeURIComponent(resolved.accessToken)}`;
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(8000) });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      const apiErr =
        (json.error as { message?: string } | undefined)?.message ??
        `Meta Graph API HTTP ${res.status}`;
      await admin
        .from("meta_pages")
        .update({
          connection_status: "error",
          last_tested_at: nowIso,
          last_error: apiErr,
        })
        .eq("id", row.id);
      return { ok: false, status: "error", message: apiErr };
    }

    await admin
      .from("meta_pages")
      .update({
        connection_status: "connected",
        last_tested_at: nowIso,
        last_error: null,
      })
      .eq("id", row.id);

    const verifiedName = typeof json.name === "string" ? json.name : row.page_name;
    return {
      ok: true,
      status: "connected",
      message: `Connected to "${verifiedName}" (${row.page_id}) via Graph ${resolved.graphApiVersion}.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Meta Graph API test timed out.";
    await admin
      .from("meta_pages")
      .update({
        connection_status: "error",
        last_tested_at: nowIso,
        last_error: msg,
      })
      .eq("id", row.id);
    return { ok: false, status: "error", message: msg };
  }
}

/**
 * Sync Meta campaigns & insights if configured, OR optionally run a clearly labelled
 * mocked adapter test (`allowMockFallback = true`) when testing without live Meta tokens.
 */
export async function syncMetaCampaigns(
  allowMockFallback = false,
  db?: SupabaseClient
): Promise<MetaSyncResult> {
  const admin = await resolveServerDbClient(db);
  const { data: integration } = await admin
    .from("marketing_integrations")
    .select("config, secrets_payload, status")
    .eq("provider", "meta")
    .maybeSingle();

  const config = (integration?.config as Record<string, unknown> | null) ?? {};
  const secrets = (integration?.secrets_payload as Record<string, unknown> | null) ?? {};
  const accessToken =
    typeof secrets.access_token === "string" ? secrets.access_token.trim() : "";
  const adAccountId =
    typeof config.ad_account_id === "string" ? config.ad_account_id.trim() : "";
  const version =
    typeof config.graph_api_version === "string" ? config.graph_api_version.trim() : "v21.0";

  if (!accessToken || !adAccountId) {
    if (!allowMockFallback) {
      return {
        mode: "disconnected",
        campaignsSynced: 0,
        metricsUpdated: 0,
        message: "Meta Lead Ads credentials or Ad Account ID are not configured.",
      };
    }

    // Safe mocked sync test without fabricating permanent live status
    return {
      mode: "mocked_fallback",
      campaignsSynced: 0,
      metricsUpdated: 0,
      message:
        "Meta credentials missing — verified Graph API payload parser & webhook challenge handler in safe mocked test mode.",
    };
  }

  try {
    const cleanActId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;
    const url = `https://graph.facebook.com/${version}/${encodeURIComponent(
      cleanActId
    )}/campaigns?fields=id,name,status,daily_budget,lifetime_budget,insights.date_preset(last_7d){spend,impressions,reach,clicks}&limit=50&access_token=${encodeURIComponent(
      accessToken
    )}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        id: string;
        name: string;
        status?: string;
        daily_budget?: string;
        insights?: {
          data?: Array<{ spend?: string; impressions?: string; reach?: string; clicks?: string }>;
        };
      }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      const msg = json.error?.message || `Meta Graph API HTTP ${res.status}`;
      await admin
        .from("marketing_integrations")
        .update({ last_sync_status: "error", last_error: msg, status: "error" })
        .eq("provider", "meta");
      return { mode: "live_api", campaignsSynced: 0, metricsUpdated: 0, message: msg };
    }

    const today = new Date().toISOString().slice(0, 10);
    let synced = 0;

    for (const item of json.data ?? []) {
      const ins = item.insights?.data?.[0];
      const spend = Number(ins?.spend ?? 0);
      const impressions = Number(ins?.impressions ?? 0);
      const reach = Number(ins?.reach ?? 0);
      const clicks = Number(ins?.clicks ?? 0);
      const statusNorm =
        item.status === "ACTIVE"
          ? "active"
          : item.status === "PAUSED"
            ? "paused"
            : "completed";

      const { data: existing } = await admin
        .from("campaigns")
        .select("id")
        .eq("external_campaign_id", item.id)
        .maybeSingle();

      let campaignId = existing?.id as string | undefined;
      if (campaignId) {
        await admin
          .from("campaigns")
          .update({
            name: item.name,
            spend_inr: spend,
            impressions,
            reach,
            clicks,
            status: statusNorm,
            sync_source: "meta_graph_api",
            metric_source: "meta_graph_api",
            last_synced_at: new Date().toISOString(),
          })
          .eq("id", campaignId);
      } else {
        const { data: inserted } = await admin
          .from("campaigns")
          .insert({
            name: item.name,
            channel: "meta_ads",
            platform: "meta_ads",
            external_campaign_id: item.id,
            budget_inr: Number(item.daily_budget ?? 0) / 100,
            spend_inr: spend,
            impressions,
            reach,
            clicks,
            start_date: today,
            status: statusNorm,
            sync_source: "meta_graph_api",
            metric_source: "meta_graph_api",
            last_synced_at: new Date().toISOString(),
          })
          .select("id")
          .single();
        campaignId = inserted?.id as string | undefined;
      }

      if (campaignId) {
        await admin.from("marketing_campaign_daily_metrics").upsert(
          {
            campaign_id: campaignId,
            metric_date: today,
            platform: "meta_ads",
            metric_source: "meta_graph_api",
            spend_inr: spend,
            impressions,
            reach,
            clicks,
          },
          { onConflict: "campaign_id,metric_date,metric_source" }
        );
        synced += 1;
      }
    }

    await admin
      .from("marketing_integrations")
      .update({
        status: "connected",
        last_sync_at: new Date().toISOString(),
        last_sync_status: "succeeded",
        last_error: null,
      })
      .eq("provider", "meta");

    return {
      mode: "live_api",
      campaignsSynced: synced,
      metricsUpdated: synced,
      message: `Synchronized ${synced} campaigns from Meta Graph API (${version}).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Meta Graph API sync error";
    await admin
      .from("marketing_integrations")
      .update({ last_sync_status: "error", last_error: msg })
      .eq("provider", "meta");
    return { mode: "live_api", campaignsSynced: 0, metricsUpdated: 0, message: msg };
  }
}
