import { NextRequest, NextResponse } from "next/server";
import { processWhatsappWebhookEvents } from "@/modules/marketing/adapters/whatsapp";
import { safeTokenEquals } from "@/modules/marketing/crypto";
import { resolveWebhookDbClient } from "@/modules/marketing/db";

/** Meta WhatsApp Cloud API Webhook Challenge Verification (`GET`). */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode !== "subscribe" || !challenge || !token) {
    return NextResponse.json({ ok: false, error: "Invalid WhatsApp challenge request" }, { status: 403 });
  }

  const admin = await resolveWebhookDbClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured for WhatsApp webhook." },
      { status: 503 }
    );
  }

  const { data: integration } = await admin
    .from("marketing_integrations")
    .select("secrets_payload")
    .eq("provider", "whatsapp")
    .maybeSingle();

  const secrets = (integration?.secrets_payload as Record<string, unknown> | null) ?? {};
  const expectedToken = typeof secrets.verify_token === "string" ? secrets.verify_token.trim() : "";

  if (expectedToken && safeTokenEquals(token, expectedToken)) {
    return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  return NextResponse.json({ ok: false, error: "Invalid WhatsApp verify token" }, { status: 403 });
}

/** Meta WhatsApp Delivery Receipts (`sent`/`delivered`/`read`/`failed`) & STOP Opt-out handler. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Malformed WhatsApp webhook payload" }, { status: 400 });
  }

  const admin = await resolveWebhookDbClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY not configured for WhatsApp webhook." },
      { status: 503 }
    );
  }

  const summary = await processWhatsappWebhookEvents(body, admin);
  return NextResponse.json({ ok: true, ...summary });
}
