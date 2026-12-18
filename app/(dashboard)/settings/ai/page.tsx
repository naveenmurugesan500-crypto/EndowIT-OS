import { redirect } from "next/navigation";
import { AiSettingsClient } from "@/components/settings/AiSettingsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { createClient } from "@/lib/supabase/server";
import type { AiSettingsConfig } from "@/modules/ai/actions";

export const dynamic = "force-dynamic";

const DEFAULT_AI_SETTINGS: AiSettingsConfig = {
  provider: "huggingface",
  default_model: "Qwen/Qwen2.5-7B-Instruct",
  enabled_languages: ["en", "ta"],
  auto_summarize_on_n8n: false,
};

export default async function SettingsAiPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasAnyPermission(user, ["ai.settings.manage", "settings:manage_roles"])) {
    redirect("/settings");
  }

  const supabase = await createClient();
  const [{ data: org }, { data: logs }] = await Promise.all([
    supabase
      .from("organization_settings")
      .select("ai_settings")
      .eq("singleton_key", "default")
      .maybeSingle(),
    supabase
      .from("ai_interaction_logs")
      .select("id, task_type, language, model_name, status, latency_ms, error_message, created_at")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const initialSettings: AiSettingsConfig = {
    ...DEFAULT_AI_SETTINGS,
    ...((org?.ai_settings as Partial<AiSettingsConfig> | null) ?? {}),
  };

  const envConfigured = Boolean(
    process.env.AI_SERVICE_URL?.trim() && process.env.AI_SERVICE_SHARED_SECRET?.trim()
  );

  return (
    <AiSettingsClient
      initialSettings={initialSettings}
      logs={logs ?? []}
      envConfigured={envConfigured}
    />
  );
}
