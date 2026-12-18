import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { createClient } from "@/lib/supabase/server";
import { requestAiLeadAssist } from "@/lib/ai/client";

const aiAssistSchema = z.object({
  leadId: z.string().uuid(),
  taskType: z.enum(["summarize_lead", "draft_reply", "translate"]),
  language: z.enum(["en", "ta"]).default("en"),
  leadName: z.string().trim().min(1).max(120),
  courseName: z.string().trim().max(160).optional(),
  stage: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(4000).optional(),
});

export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor || !actor.isActive) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  if (!hasAnyPermission(actor, ["ai.assistant.use", "ai.settings.manage"])) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const raw = await request.json().catch(() => null);
  const parsed = aiAssistSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid AI request payload" },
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

  const supabase = await createClient();
  await supabase.from("ai_interaction_logs").insert({
    actor_id: actor.id,
    branch_id: actor.branchId,
    entity_type: "lead",
    entity_id: parsed.data.leadId,
    task_type: parsed.data.taskType,
    language: parsed.data.language,
    provider: result.provider,
    model_name: result.model ?? null,
    status: result.ok ? "completed" : "failed",
    latency_ms: result.latencyMs,
    error_message: result.error ?? null,
  });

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
