import { NextRequest, NextResponse } from "next/server";
import { ingestExternalLead } from "@/modules/marketing/capture";
import { safeTokenEquals, sha256Hex, verifyHmacSha256 } from "@/modules/marketing/crypto";
import { resolveWebhookDbClient } from "@/modules/marketing/db";
import { websiteCaptureSchema } from "@/modules/marketing/validations";

/** Inbound n8n Webhook Endpoint (`POST`). */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-endowit-signature");
  const apiKeyHeader = request.headers.get("x-endowit-api-key");

  if (!signature && !apiKeyHeader) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized n8n webhook request (missing signature or API key)" },
      { status: 401 }
    );
  }

  const admin = await resolveWebhookDbClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured for public n8n webhook." },
      { status: 503 }
    );
  }

  const { data: integration } = await admin
    .from("marketing_integrations")
    .select("secrets_payload")
    .eq("provider", "n8n")
    .maybeSingle();

  const secrets = (integration?.secrets_payload as Record<string, unknown> | null) ?? {};
  const signingSecret =
    (typeof secrets.signing_secret === "string" && secrets.signing_secret.trim()) ||
    process.env.N8N_WEBHOOK_SECRET ||
    "";
  const inboundKey =
    typeof secrets.inbound_api_key === "string" ? secrets.inbound_api_key.trim() : "";

  const hmacOk = Boolean(signingSecret && verifyHmacSha256(rawBody, signature, signingSecret));
  const keyOk = Boolean(inboundKey && safeTokenEquals(apiKeyHeader, inboundKey));

  if (!hmacOk && !keyOk) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized n8n webhook request (invalid signature or API key)" },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const sourceSlugRaw = typeof body.sourceSlug === "string" ? body.sourceSlug : "website";
  const allowedSources = new Set([
    "meta_ads",
    "google_ads",
    "website",
    "organic",
    "manual",
    "referral",
    "whatsapp",
    "other",
  ]);
  const sourceSlug = (allowedSources.has(sourceSlugRaw) ? sourceSlugRaw : "other") as
    | "meta_ads"
    | "google_ads"
    | "website"
    | "organic"
    | "manual"
    | "referral"
    | "whatsapp"
    | "other";

  const parsed = websiteCaptureSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid n8n lead payload" },
      { status: 400 }
    );
  }

  const idemHeader = request.headers.get("x-endowit-idempotency-key")?.trim();
  const idempotencyKey =
    idemHeader ||
    (typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()) ||
    sha256Hex(`n8n:${rawBody}`);

  const res = await ingestExternalLead({
    provider: "n8n",
    sourceSlug,
    idempotencyKey,
    externalEventId: typeof body.externalEventId === "string" ? body.externalEventId : null,
    fullName: parsed.data.fullName,
    phone: parsed.data.phone,
    email: parsed.data.email || null,
    city: parsed.data.city || null,
    interestedCourse: parsed.data.interestedCourse || null,
    utmSource: parsed.data.utmSource || "n8n",
    utmMedium: parsed.data.utmMedium || null,
    utmCampaign: parsed.data.utmCampaign || null,
    adsetName: typeof body.adsetName === "string" ? body.adsetName : null,
    adName: typeof body.adName === "string" ? body.adName : null,
    whatsappOptIn: parsed.data.whatsappOptIn,
    rawPayload: body,
    db: admin,
  });

  await admin.from("automation_logs").upsert(
    {
      event_name: typeof body.event === "string" ? body.event : "n8n.lead_ingest",
      direction: "inbound",
      payload: { status: res.status, lead_id: res.leadId ?? null },
      status_code: res.ok ? 200 : 400,
      success: res.ok,
      error_message: res.error ?? null,
      idempotency_key: `in:${idempotencyKey}`,
      attempt_count: 1,
      retryable: !res.ok,
    },
    { onConflict: "idempotency_key" }
  );

  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}
