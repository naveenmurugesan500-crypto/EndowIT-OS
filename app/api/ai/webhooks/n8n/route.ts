import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requestAiLeadAssist } from "@/lib/ai/client";
import { verifyHmacSha256 } from "@/modules/marketing/crypto";
import { resolveWebhookDbClient } from "@/modules/marketing/db";

const n8nAiSchema = z.object({
  leadId: z.string().uuid().optional(),
  taskType: z.enum(["summarize_lead", "draft_reply", "translate"]),
  language: z.enum(["en", "ta"]).default("en"),
  leadName: z.string().trim().min(1).max(120),
  courseName: z.string().trim().max(160).optional(),
  stage: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(4000).optional(),
});

/** Inbound n8n AI Workflow Webhook (`POST /api/ai/webhooks/n8n`). */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-endowit-signature");
  const secret = process.env.N8N_WEBHOOK_SECRET?.trim() || "";

  if (!secret || !verifyHmacSha256(rawBody, signature, secret)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized n8n AI webhook request" },
      { status: 401 }
    );
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = n8nAiSchema.safeParse(rawJson);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid AI webhook payload" },
      { status: 400 }
    );
  }

  const result = await requestAiLeadAssist({
    taskType: parsed.data.taskType,
    language: parsed.data.language,
    leadName: parsed.data.leadName,
    courseName: parsed.data.courseName,
    stage: parsed.data.stage,
    notes: parsed.data.notes,
  });

  const admin = await resolveWebhookDbClient();
  if (admin) {
    await admin.from("ai_interaction_logs").insert({
      entity_type: "lead",
      entity_id: parsed.data.leadId ?? null,
      task_type: parsed.data.taskType,
      language: parsed.data.language,
      provider: result.provider,
      model_name: result.model ?? null,
      status: result.ok ? "completed" : "failed",
      latency_ms: result.latencyMs,
      error_message: result.error ?? null,
    });
  }

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, status: result.status, error: result.error },
      { status: result.status === "disconnected" ? 503 : 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    provider: result.provider,
    model: result.model,
    language: parsed.data.language,
    output: result.output,
  });
}
