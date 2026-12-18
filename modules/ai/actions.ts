"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyPermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";

const aiSettingsSchema = z.object({
  provider: z.literal("huggingface").default("huggingface"),
  default_model: z.string().trim().min(3).max(160),
  enabled_languages: z.array(z.enum(["en", "ta"])).min(1),
  auto_summarize_on_n8n: z.boolean().default(false),
});

export type AiSettingsConfig = z.infer<typeof aiSettingsSchema>;

export async function saveAiSettingsAction(
  input: AiSettingsConfig
): Promise<ActionResult<{ saved: boolean }>> {
  try {
    const actor = await requireAnyPermission(["ai.settings.manage", "settings:manage_roles"]);
    const parsed = aiSettingsSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase
      .from("organization_settings")
      .upsert(
        {
          singleton_key: "default",
          ai_settings: parsed,
          updated_by: actor.id,
        },
        { onConflict: "singleton_key" }
      );

    if (error) {
      throw new AppError(error.message, "AI_SETTINGS_SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "ai",
      action: "update_ai_settings",
      entityType: "organization_settings",
      newData: parsed as unknown as Record<string, unknown>,
    });

    revalidatePath("/settings/ai");
    return { ok: true, data: { saved: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function testAiServiceHealthAction(): Promise<
  ActionResult<{
    connected: boolean;
    hfConfigured: boolean;
    model?: string;
    message: string;
  }>
> {
  try {
    await requireAnyPermission(["ai.settings.manage", "settings:manage_roles"]);
    const baseUrl = process.env.AI_SERVICE_URL?.trim().replace(/\/+$/, "");
    if (!baseUrl) {
      return {
        ok: true,
        data: {
          connected: false,
          hfConfigured: false,
          message: "AI_SERVICE_URL is not configured in server environment variables.",
        },
      };
    }

    const res = await fetch(`${baseUrl}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(8000),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: true,
        data: {
          connected: false,
          hfConfigured: false,
          message: `AI service health check returned HTTP ${res.status}.`,
        },
      };
    }

    return {
      ok: true,
      data: {
        connected: true,
        hfConfigured: Boolean(json.hf_configured),
        model: typeof json.model === "string" ? json.model : undefined,
        message: `Connected to ${typeof json.service === "string" ? json.service : "AI service"}.`,
      },
    };
  } catch (error) {
    return toActionError(error);
  }
}
