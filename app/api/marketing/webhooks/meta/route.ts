import { NextRequest, NextResponse } from "next/server";
import { fetchMetaLeadDetails, parseMetaFieldData } from "@/modules/marketing/adapters/meta";
import { ingestExternalLead } from "@/modules/marketing/capture";
import { safeTokenEquals, sha256Hex, verifyHmacSha256 } from "@/modules/marketing/crypto";
import { resolveWebhookDbClient } from "@/modules/marketing/db";

/** Meta Graph API Webhook Subscription Verification (`GET`). */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode !== "subscribe" || !challenge || !token) {
    return NextResponse.json({ ok: false, error: "Invalid Meta webhook challenge request" }, { status: 403 });
  }

  const admin = await resolveWebhookDbClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured for public webhook verification." },
      { status: 503 }
    );
  }

  const { data: integration } = await admin
    .from("marketing_integrations")
    .select("secrets_payload")
    .eq("provider", "meta")
    .maybeSingle();

  const secrets = (integration?.secrets_payload as Record<string, unknown> | null) ?? {};
  const expectedToken = typeof secrets.verify_token === "string" ? secrets.verify_token.trim() : "";

  if (expectedToken && safeTokenEquals(token, expectedToken)) {
    return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  return NextResponse.json({ ok: false, error: "Invalid Meta webhook verify token" }, { status: 403 });
}

/** Meta Lead Ads (`leadgen`) Webhook Event Receiver (`POST`). */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signatureHeader = request.headers.get("x-hub-signature-256");

  const admin = await resolveWebhookDbClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured for public webhooks." },
      { status: 503 }
    );
  }

  const { data: integration } = await admin
    .from("marketing_integrations")
    .select("secrets_payload")
    .eq("provider", "meta")
    .maybeSingle();

  const secrets = (integration?.secrets_payload as Record<string, unknown> | null) ?? {};
  const appSecret = typeof secrets.app_secret === "string" ? secrets.app_secret.trim() : "";

  if (appSecret && !verifyHmacSha256(rawBody, signatureHeader, appSecret)) {
    return NextResponse.json({ ok: false, error: "Invalid X-Hub-Signature-256" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Malformed JSON payload" }, { status: 400 });
  }

  const entries = Array.isArray(body.entry) ? (body.entry as Array<Record<string, unknown>>) : [];
  if (entries.length === 0) {
    return NextResponse.json({ ok: false, error: "Missing Meta webhook entries" }, { status: 400 });
  }

  const results: Array<{
    pageId: string;
    leadgenId: string;
    status: string;
    leadId?: string;
    error?: string;
  }> = [];

  for (const entry of entries) {
    const entryPageId = typeof entry.id === "string" ? entry.id.trim() : "";
    const changes = Array.isArray(entry.changes)
      ? (entry.changes as Array<Record<string, unknown>>)
      : [];

    for (const change of changes) {
      if (change.field !== "leadgen") continue;
      const val = (change.value as Record<string, unknown> | undefined) ?? {};
      const leadgenId = typeof val.leadgen_id === "string" ? val.leadgen_id.trim() : "";
      const pageId =
        (typeof val.page_id === "string" && val.page_id.trim()) || entryPageId;
      if (!leadgenId) continue;

      const inlineFieldData = Array.isArray(val.field_data) ? val : null;
      let leadDetails = inlineFieldData ? parseMetaFieldData(leadgenId, val) : undefined;

      if (!leadDetails) {
        const fetched = await fetchMetaLeadDetails(leadgenId, admin, pageId);
        if (!fetched.ok || !fetched.lead) {
          results.push({ pageId, leadgenId, status: "failed", error: fetched.error });
          continue;
        }
        leadDetails = fetched.lead;
      }

      const idempotencyKey = sha256Hex(`meta:leadgen:${leadgenId}`);
      const ingested = await ingestExternalLead({
        provider: "meta",
        sourceSlug: "meta_ads",
        idempotencyKey,
        externalEventId: leadgenId,
        fullName: leadDetails.fullName,
        phone: leadDetails.phone,
        email: leadDetails.email,
        city: leadDetails.city,
        interestedCourse: leadDetails.interestedCourse,
        externalCampaignId:
          leadDetails.campaignIdExternal ??
          (typeof val.campaign_id === "string" ? val.campaign_id : undefined),
        campaignName: leadDetails.campaignName,
        adsetName: leadDetails.adsetName,
        adName: leadDetails.adName,
        formId: leadDetails.formId ?? (typeof val.form_id === "string" ? val.form_id : undefined),
        utmSource: leadDetails.utmSource,
        utmMedium: "paid_social",
        utmCampaign: leadDetails.campaignName,
        rawPayload: val,
        db: admin,
      });

      if (pageId) {
        await admin
          .from("marketing_webhook_events")
          .update({ page_id: pageId })
          .eq("idempotency_key", idempotencyKey);

        await admin
          .from("meta_pages")
          .update({
            last_webhook_at: new Date().toISOString(),
            webhook_subscription_status: "subscribed",
            last_error: ingested.status === "failed" ? (ingested.error ?? null) : null,
          })
          .eq("page_id", pageId);
      }

      results.push({
        pageId,
        leadgenId,
        status: ingested.status,
        leadId: ingested.leadId,
        error: ingested.error,
      });
    }
  }

  return NextResponse.json({ ok: true, processed: results.length, results });
}
