import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { requestAiLeadAssist } from "@/lib/ai/client";
import { PERMISSIONS } from "@/lib/permissions/matrix";

describe("Hugging Face FastAPI AI Client (Phase 1)", () => {
  const originalUrl = process.env.AI_SERVICE_URL;
  const originalSecret = process.env.AI_SERVICE_SHARED_SECRET;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalUrl === undefined) delete process.env.AI_SERVICE_URL;
    else process.env.AI_SERVICE_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.AI_SERVICE_SHARED_SECRET;
    else process.env.AI_SERVICE_SHARED_SECRET = originalSecret;
  });

  it("includes ai.assistant.use and ai.settings.manage in RBAC matrix", () => {
    expect(PERMISSIONS).toContain("ai.assistant.use");
    expect(PERMISSIONS).toContain("ai.settings.manage");
  });

  it("returns disconnected cleanly when AI_SERVICE_URL is not configured", async () => {
    delete process.env.AI_SERVICE_URL;
    delete process.env.AI_SERVICE_SHARED_SECRET;

    const res = await requestAiLeadAssist({
      taskType: "summarize_lead",
      language: "en",
      leadName: "Karthik",
    });

    expect(res.ok).toBe(false);
    expect(res.status).toBe("disconnected");
  });

  it("forwards English and Tamil requests with X-AI-Service-Secret", async () => {
    process.env.AI_SERVICE_URL = "https://ai.endowit.internal";
    process.env.AI_SERVICE_SHARED_SECRET = "test-shared-secret";

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          provider: "huggingface",
          model: "Qwen/Qwen2.5-7B-Instruct",
          language: "ta",
          output: "வணக்கம் கார்த்திக், Full Stack பயிற்சி குறித்து பேசலாம்.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await requestAiLeadAssist({
      taskType: "draft_reply",
      language: "ta",
      leadName: "Karthik",
      courseName: "Full Stack Development",
    });

    expect(res.ok).toBe(true);
    expect(res.status).toBe("completed");
    expect(res.output).toContain("வணக்கம்");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init?.headers as Record<string, string>)["X-AI-Service-Secret"]).toBe(
      "test-shared-secret"
    );
  });
});
