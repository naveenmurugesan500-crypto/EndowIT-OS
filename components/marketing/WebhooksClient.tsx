"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, Webhook } from "lucide-react";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { MarketingNavTabs } from "@/components/marketing/MarketingNavTabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  createWebhookSubscriptionAction,
  replayWebhookEventAction,
  retryAutomationLogAction,
  toggleWebhookSubscriptionAction,
} from "@/modules/marketing/actions";
import { N8N_EVENT_CATALOG } from "@/modules/marketing/constants";

interface WebhooksClientProps {
  subscriptions: Array<Record<string, unknown>>;
  automationLogs: Array<Record<string, unknown>>;
  webhookEvents: Array<Record<string, unknown>>;
  canManage: boolean;
}

export function WebhooksClient({
  subscriptions,
  automationLogs,
  webhookEvents,
  canManage,
}: WebhooksClientProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [eventName, setEventName] = React.useState<string>("lead.created");
  const [targetUrl, setTargetUrl] = React.useState("");
  const [signingSecret, setSigningSecret] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok: boolean; text: string } | null>(null);

  const handleCreateSub = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await createWebhookSubscriptionAction({
      name,
      eventName,
      targetUrl,
      signingSecret,
      isActive: true,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setModalOpen(false);
    setName("");
    setTargetUrl("");
    setSigningSecret("");
    setFeedback({ ok: true, text: `Webhook subscription "${name}" added.` });
    router.refresh();
  };

  const handleToggleSub = async (id: string, isActive: boolean) => {
    const res = await toggleWebhookSubscriptionAction({ id, isActive: !isActive });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    router.refresh();
  };

  const handleReplayEvent = async (id: string) => {
    setBusy(true);
    const res = await replayWebhookEventAction(id);
    setBusy(false);
    setFeedback({
      ok: res.ok,
      text: res.ok ? "Webhook event queued/replayed cleanly." : res.error,
    });
    router.refresh();
  };

  const handleRetryLog = async (id: string) => {
    setBusy(true);
    const res = await retryAutomationLogAction(id);
    setBusy(false);
    setFeedback({
      ok: res.ok,
      text: res.ok ? "Outbound webhook delivery retried." : res.error,
    });
    router.refresh();
  };

  return (
    <div>
      <PageHeader
        title="Webhooks & Event Delivery"
        description="Outbound n8n event subscriptions, inbound capture logs, idempotency checks & failure replay."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Webhook Subscription
            </Button>
          ) : undefined
        }
      />

      <MarketingNavTabs />

      {feedback ? (
        <div
          className={`mb-4 rounded-lg border px-4 py-3 text-xs font-medium ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Webhook className="h-4 w-4 text-indigo-600" />
              Active Outbound Subscriptions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {subscriptions.length === 0 ? (
              <p className="text-xs text-slate-500">No custom webhook subscriptions registered yet.</p>
            ) : (
              subscriptions.map((sub) => (
                <div key={String(sub.id)} className="rounded-lg border p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{String(sub.name)}</span>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={sub.is_active ? "active" : "paused"} />
                      {canManage ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleToggleSub(String(sub.id), Boolean(sub.is_active))}
                        >
                          {sub.is_active ? "Disable" : "Enable"}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-indigo-600">{String(sub.event_name)}</div>
                  <div className="mt-0.5 truncate text-slate-500">{String(sub.target_url)}</div>
                  {sub.secret_masked ? (
                    <div className="mt-1 text-[11px] text-slate-500">
                      Secret: <span className="font-mono">{String(sub.secret_masked)}</span>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Outbound &amp; Inbound Webhook Logs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {automationLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No webhook deliveries logged yet.</p>
            ) : (
              automationLogs.slice(0, 12).map((log) => (
                <div key={String(log.id)} className="flex items-center justify-between border-b pb-2 text-xs last:border-0">
                  <div>
                    <div className="font-medium text-slate-900">
                      {String(log.event_name)} ({String(log.direction)})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      HTTP {String(log.status_code ?? "ERR")} · <DateTimeText value={String(log.created_at)} mode="datetime" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={log.success ? "succeeded" : "failed"} />
                    {canManage && !log.success && log.retryable ? (
                      <Button variant="outline" size="sm" disabled={busy} onClick={() => handleRetryLog(String(log.id))}>
                        <RotateCcw className="h-3 w-3" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">
            Idempotent Inbound Ingestion Events (Meta / Website / n8n)
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2">Provider</th>
                <th className="py-2">Event</th>
                <th className="py-2">Status</th>
                <th className="py-2">Attempts</th>
                <th className="py-2">Error</th>
                <th className="py-2">Received (IST)</th>
                <th className="py-2 text-right">Replay</th>
              </tr>
            </thead>
            <tbody>
              {webhookEvents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-4 text-slate-500">
                    No inbound capture events received yet.
                  </td>
                </tr>
              ) : (
                webhookEvents.map((ev) => (
                  <tr key={String(ev.id)} className="border-b last:border-0">
                    <td className="py-2 font-medium">{String(ev.provider)}</td>
                    <td className="py-2">{String(ev.event_type)}</td>
                    <td className="py-2"><StatusBadge status={String(ev.status)} /></td>
                    <td className="py-2">{Number(ev.attempts ?? 1)} / {Number(ev.max_attempts ?? 5)}</td>
                    <td className="py-2 max-w-xs truncate text-rose-600">{String(ev.error_message ?? "—")}</td>
                    <td className="py-2"><DateTimeText value={String(ev.received_at)} mode="datetime" /></td>
                    <td className="py-2 text-right">
                      {canManage && (ev.status === "failed" || ev.status === "retrying") ? (
                        <Button variant="outline" size="sm" disabled={busy} onClick={() => handleReplayEvent(String(ev.id))}>
                          Replay
                        </Button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add n8n / Outbound Webhook Subscription"
      >
        <form onSubmit={handleCreateSub} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Subscription Name *</label>
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="n8n Lead Alert Flow" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Event Trigger *</label>
            <select
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
            >
              {N8N_EVENT_CATALOG.map((ev) => (
                <option key={ev} value={ev}>{ev}</option>
              ))}
              <option value="*">* (All Marketing Events)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Target HTTPS Webhook URL *</label>
            <Input type="url" required value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="https://n8n.endowit.in/webhook/..." />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">HMAC Secret (masked after save)</label>
            <Input type="password" value={signingSecret} onChange={(e) => setSigningSecret(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save Subscription"}</Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
