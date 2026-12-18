import "server-only";

export type AiTaskType = "summarize_lead" | "draft_reply" | "translate";
export type AiLanguage = "en" | "ta";

export interface AiLeadAssistInput {
  taskType: AiTaskType;
  language: AiLanguage;
  leadName: string;
  courseName?: string;
  stage?: string;
  notes?: string;
}

export interface AiLeadAssistResult {
  ok: boolean;
  status: "completed" | "disconnected" | "failed";
  provider: string;
  model?: string;
  output?: string;
  latencyMs: number;
  error?: string;
}

/**
 * Server-only client calling the Python FastAPI Hugging Face service.
 * Never exposes AI_SERVICE_SHARED_SECRET or HF_TOKEN to browser bundles.
 */
export async function requestAiLeadAssist(
  input: AiLeadAssistInput
): Promise<AiLeadAssistResult> {
  const started = Date.now();
  const baseUrl = process.env.AI_SERVICE_URL?.trim().replace(/\/+$/, "");
  const sharedSecret = process.env.AI_SERVICE_SHARED_SECRET?.trim();

  if (!baseUrl || !sharedSecret) {
    return {
      ok: false,
      status: "disconnected",
      provider: "huggingface",
      latencyMs: Date.now() - started,
      error:
        "AI service is not configured. Set AI_SERVICE_URL and AI_SERVICE_SHARED_SECRET in server environment variables.",
    };
  }

  try {
    const res = await fetch(`${baseUrl}/v1/leads/assist`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-AI-Service-Secret": sharedSecret,
      },
      body: JSON.stringify({
        task_type: input.taskType,
        language: input.language,
        lead_name: input.leadName,
        course_name: input.courseName || "IT / Digital Marketing Program",
        stage: input.stage || "New Lead",
        notes: input.notes || "",
      }),
      signal: AbortSignal.timeout(22000),
    });

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: "failed",
        provider: "huggingface",
        latencyMs: Date.now() - started,
        error:
          (typeof json.detail === "string" && json.detail) ||
          `AI service HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      status: "completed",
      provider: typeof json.provider === "string" ? json.provider : "huggingface",
      model: typeof json.model === "string" ? json.model : undefined,
      output: typeof json.output === "string" ? json.output : "",
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      ok: false,
      status: "failed",
      provider: "huggingface",
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "AI service request failed",
    };
  }
}
