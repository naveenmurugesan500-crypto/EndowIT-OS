"use client";

import * as React from "react";
import { Sparkles, Copy, Check } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function AiLeadAssistant({
  leadId,
  leadName,
  courseName,
  stage,
  notes,
}: {
  leadId: string;
  leadName: string;
  courseName?: string | null;
  stage?: string | null;
  notes?: string | null;
}) {
  const [language, setLanguage] = React.useState<"en" | "ta">("en");
  const [loading, setLoading] = React.useState(false);
  const [output, setOutput] = React.useState<string>("");
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  const runTask = async (taskType: "summarize_lead" | "draft_reply") => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          taskType,
          language,
          leadName,
          courseName: courseName ?? undefined,
          stage: stage ?? undefined,
          notes: notes ?? undefined,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; output?: string; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "AI request failed");
      } else {
        setOutput(json.output ?? "");
      }
    } catch {
      setError("Network error contacting AI assistant.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-blue-600" />
            AI Lead Assistant (Hugging Face)
          </CardTitle>
          <CardDescription>
            Generate counsellor summaries and follow-up drafts in English or Tamil (தமிழ்).
          </CardDescription>
        </div>
        <select
          aria-label="AI output language"
          value={language}
          onChange={(e) => setLanguage(e.target.value as "en" | "ta")}
          className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium"
        >
          <option value="en">English</option>
          <option value="ta">தமிழ் (Tamil)</option>
        </select>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => runTask("summarize_lead")}
          >
            {loading ? "Generating..." : "Summarize Lead"}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={loading}
            onClick={() => runTask("draft_reply")}
          >
            {loading ? "Generating..." : "Draft Follow-up Reply"}
          </Button>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {error}
          </div>
        )}

        {output && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">
                {language === "ta" ? "தமிழ் பரிந்துரை" : "AI Suggestion"}
              </span>
              <Button type="button" size="sm" variant="outline" onClick={handleCopy}>
                {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <Copy className="mr-1 h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800">{output}</pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
