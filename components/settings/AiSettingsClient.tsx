"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Sparkles, RefreshCw, Save } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DateTimeText } from "@/components/shared/DateTimeText";
import {
  saveAiSettingsAction,
  testAiServiceHealthAction,
  type AiSettingsConfig,
} from "@/modules/ai/actions";

interface AiLogRow {
  id: string;
  task_type: string;
  language: string;
  model_name: string | null;
  status: string;
  latency_ms: number | null;
  error_message: string | null;
  created_at: string;
}

export function AiSettingsClient({
  initialSettings,
  logs,
  envConfigured,
}: {
  initialSettings: AiSettingsConfig;
  logs: AiLogRow[];
  envConfigured: boolean;
}) {
  const router = useRouter();
  const [defaultModel, setDefaultModel] = React.useState(initialSettings.default_model);
  const [enEnabled, setEnEnabled] = React.useState(
    initialSettings.enabled_languages.includes("en")
  );
  const [taEnabled, setTaEnabled] = React.useState(
    initialSettings.enabled_languages.includes("ta")
  );
  const [autoSummarize, setAutoSummarize] = React.useState(initialSettings.auto_summarize_on_n8n);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const totalCalls = logs.length;
  const completedCalls = logs.filter((l) => l.status === "completed").length;
  const avgLatency =
    completedCalls > 0
      ? Math.round(
          logs
            .filter((l) => l.status === "completed" && typeof l.latency_ms === "number")
            .reduce((acc, l) => acc + (l.latency_ms ?? 0), 0) / completedCalls
        )
      : 0;
  const tamilCalls = logs.filter((l) => l.language === "ta").length;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const langs: Array<"en" | "ta"> = [];
    if (enEnabled) langs.push("en");
    if (taEnabled) langs.push("ta");
    if (langs.length === 0) {
      setFeedback({ type: "err", text: "Enable at least one language (English or Tamil)." });
      return;
    }

    setSaving(true);
    setFeedback(null);
    const res = await saveAiSettingsAction({
      provider: "huggingface",
      default_model: defaultModel,
      enabled_languages: langs,
      auto_summarize_on_n8n: autoSummarize,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: "AI & Hugging Face configuration saved." });
    router.refresh();
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    const res = await testAiServiceHealthAction();
    setTesting(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: res.data.connected ? "ok" : "err",
      text: `${res.data.message}${res.data.model ? ` (Model: ${res.data.model})` : ""}`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI & Hugging Face Settings"
        description="Configure the Python FastAPI Hugging Face service, bilingual English & Tamil support, n8n AI webhooks, and usage analytics."
        actions={
          <Button type="button" variant="outline" onClick={handleTest} disabled={testing}>
            <RefreshCw className="mr-1.5 h-4 w-4" />
            {testing ? "Testing..." : "Test AI Service"}
          </Button>
        }
      />

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Service Env Status</CardDescription>
            <CardTitle className="text-lg">
              <Badge variant={envConfigured ? "success" : "warning"}>
                {envConfigured ? "Configured" : "Disconnected"}
              </Badge>
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Recent AI Requests</CardDescription>
            <CardTitle className="text-2xl">{totalCalls}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Success Rate</CardDescription>
            <CardTitle className="text-2xl">
              {totalCalls > 0 ? `${Math.round((completedCalls / totalCalls) * 100)}%` : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Avg Latency / Tamil Calls</CardDescription>
            <CardTitle className="text-2xl">
              {avgLatency > 0 ? `${avgLatency}ms` : "—"} / {tamilCalls}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-blue-600" />
            Provider & n8n Webhook Configuration
          </CardTitle>
          <CardDescription>
            n8n Webhook Endpoint: <code className="font-mono text-xs">/api/ai/webhooks/n8n</code>{" "}
            (HMAC-SHA256 via <code className="font-mono text-xs">X-EndowIT-Signature</code>)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4 text-sm">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="ai-model">
                Default Hugging Face Model
              </label>
              <input
                id="ai-model"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                required
                className="w-full max-w-md rounded-md border border-slate-200 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={enEnabled}
                  onChange={(e) => setEnEnabled(e.target.checked)}
                />
                English (en)
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={taEnabled}
                  onChange={(e) => setTaEnabled(e.target.checked)}
                />
                Tamil (தமிழ் / ta)
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={autoSummarize}
                  onChange={(e) => setAutoSummarize(e.target.checked)}
                />
                Enable n8n Auto-Summarize Hook
              </label>
            </div>

            <Button type="submit" disabled={saving}>
              <Save className="mr-1.5 h-4 w-4" />
              {saving ? "Saving..." : "Save AI Configuration"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent AI Interaction Logs</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="endowit-table w-full text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Time</th>
                  <th className="px-3 py-2.5">Task</th>
                  <th className="px-3 py-2.5">Language</th>
                  <th className="px-3 py-2.5">Model</th>
                  <th className="px-3 py-2.5">Latency</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-5 text-center text-slate-500">
                      No AI interaction logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-2">
                        <DateTimeText value={log.created_at} />
                      </td>
                      <td className="px-3 py-2 font-mono">{log.task_type}</td>
                      <td className="px-3 py-2 uppercase">{log.language}</td>
                      <td className="px-3 py-2 font-mono">{log.model_name ?? "—"}</td>
                      <td className="px-3 py-2">{log.latency_ms ? `${log.latency_ms}ms` : "—"}</td>
                      <td className="px-3 py-2">
                        <Badge variant={log.status === "completed" ? "success" : "danger"}>
                          {log.status}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
