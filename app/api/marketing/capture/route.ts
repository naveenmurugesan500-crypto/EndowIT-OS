import { NextRequest, NextResponse } from "next/server";
import { ingestExternalLead } from "@/modules/marketing/capture";
import { checkSlidingRateLimit, safeTokenEquals, sha256Hex } from "@/modules/marketing/crypto";
import { resolveWebhookDbClient } from "@/modules/marketing/db";
import { websiteCaptureSchema } from "@/modules/marketing/validations";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-EndowIT-Api-Key, X-Idempotency-Key",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * Public EndowIT Website Lead Capture Endpoint.
 * - Rejects honeypot & invalid JSON/Zod payloads first
 * - Enforces per-IP sliding-window rate limiting
 * - Uses SUPABASE_SERVICE_ROLE_KEY in production (or authenticated session in dev/E2E)
 */
export async function POST(request: NextRequest) {
  try {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "unknown";

    const rawBody = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!rawBody) {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON payload." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    if (typeof rawBody.website_hp === "string" && rawBody.website_hp.trim().length > 0) {
      return NextResponse.json(
        { ok: false, error: "Spam submission rejected." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const parsed = websiteCaptureSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message ?? "Invalid enquiry details.",
          issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const admin = await resolveWebhookDbClient();
    if (!admin) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Website lead capture requires SUPABASE_SERVICE_ROLE_KEY in server environment variables for unauthenticated requests.",
        },
        { status: 503, headers: CORS_HEADERS }
      );
    }

    const { data: cfgRow } = await admin
      .from("marketing_integrations")
      .select("config, secrets_payload, status")
      .eq("provider", "website")
      .maybeSingle();

    if (cfgRow?.status === "disconnected") {
      return NextResponse.json(
        { ok: false, error: "Website lead capture endpoint is currently disabled." },
        { status: 503, headers: CORS_HEADERS }
      );
    }

    const config = (cfgRow?.config as Record<string, unknown> | null) ?? {};
    const secrets = (cfgRow?.secrets_payload as Record<string, unknown> | null) ?? {};
    const maxReq = typeof config.rate_limit_per_min === "number" ? config.rate_limit_per_min : 60;

    const rate = checkSlidingRateLimit(`web-capture:${clientIp}`, maxReq, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: "Rate limit exceeded. Please try again in a minute." },
        { status: 429, headers: CORS_HEADERS }
      );
    }

    const requireApiKey = Boolean(config.require_api_key);
    const configuredApiKey =
      typeof secrets.public_api_key === "string" ? secrets.public_api_key.trim() : "";
    if (requireApiKey && configuredApiKey) {
      const providedKey = request.headers.get("x-endowit-api-key");
      if (!safeTokenEquals(providedKey, configuredApiKey)) {
        return NextResponse.json(
          { ok: false, error: "Invalid or missing X-EndowIT-Api-Key." },
          { status: 401, headers: CORS_HEADERS }
        );
      }
    }

    const data = parsed.data;
    const headerIdem = request.headers.get("x-idempotency-key")?.trim();
    const derivedKey =
      headerIdem ||
      sha256Hex(
        `website:${data.phone.trim()}:${data.utmCampaign ?? ""}:${data.submissionTimestamp || new Date().toISOString().slice(0, 16)}`
      );

    const result = await ingestExternalLead({
      provider: "website",
      sourceSlug: "website",
      idempotencyKey: derivedKey,
      fullName: data.fullName,
      phone: data.phone,
      email: data.email || null,
      city: data.city || null,
      interestedCourse: data.interestedCourse || null,
      interestedCourseId: data.interestedCourseId || null,
      branchId: data.branchId || null,
      landingPage: data.landingPage || null,
      referrer: data.referrer || null,
      utmSource: data.utmSource || "website",
      utmMedium: data.utmMedium || null,
      utmCampaign: data.utmCampaign || null,
      utmContent: data.utmContent || null,
      utmTerm: data.utmTerm || null,
      whatsappOptIn: data.whatsappOptIn,
      rawPayload: rawBody,
      db: admin,
    });

    return NextResponse.json(
      {
        ok: result.ok,
        status: result.status,
        leadId: result.leadId,
        leadCode: result.leadCode,
        error: result.error,
      },
      { status: result.ok ? (result.status === "created" ? 201 : 200) : 400, headers: CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to process enquiry." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
