"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Mail, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { saveEmailProviderSettingsAction } from "@/modules/settings/actions";
import { retryDocumentEmailAction } from "@/modules/hr/payslips/actions";
import type {
  DocumentEmailLogRow,
  EmailProviderPublicConfig,
  EmailProviderType,
} from "@/modules/notifications/email";

export function NotificationsSettingsClient({
  config,
  logs,
  canManage,
}: {
  config: EmailProviderPublicConfig;
  logs: DocumentEmailLogRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);
  const [retryingId, setRetryingId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = React.useState({
    provider: config.provider as EmailProviderType,
    isActive: config.is_active,
    fromName: config.from_name,
    fromEmail: config.from_email ?? "",
    replyToEmail: config.reply_to_email ?? "",
    apiEndpoint: config.api_endpoint ?? "",
    apiSecret: "",
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveEmailProviderSettingsAction(form);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setForm((p) => ({ ...p, apiSecret: "" }));
    setFeedback({ type: "ok", text: "Email provider configuration saved server-side." });
    router.refresh();
  };

  const handleRetry = async (logId: string) => {
    setRetryingId(logId);
    setFeedback(null);
    const res = await retryDocumentEmailAction({ logId });
    setRetryingId(null);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: res.data.status === "sent" ? "ok" : "err",
      text: res.data.message,
    });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Email Delivery"
        description="Configure server-side email transport for automated monthly Payslip PDFs and Tax Invoice PDFs."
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

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Email Provider Configuration
            </CardTitle>
            <CardDescription>
              API secrets are encrypted at rest and never exposed in browser responses.
            </CardDescription>
          </div>
          <StatusBadge status={config.is_active ? config.provider : "disconnected"} />
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="email-provider" className="text-sm font-medium text-slate-700">
                  Delivery Provider
                </label>
                <select
                  id="email-provider"
                  disabled={!canManage}
                  value={form.provider}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      provider: e.target.value as EmailProviderType,
                      isActive: e.target.value !== "disconnected",
                    }))
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="disconnected">Disconnected (Log Only, No External Send)</option>
                  <option value="resend">Resend Transactional API</option>
                  <option value="webhook_relay">Authenticated HTTPS Webhook / n8n Email Relay</option>
                </select>
              </div>
              <div className="flex items-center gap-2 pt-7">
                <input
                  id="email-active"
                  type="checkbox"
                  disabled={!canManage || form.provider === "disconnected"}
                  checked={form.provider !== "disconnected" && form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <label htmlFor="email-active" className="text-sm font-medium text-slate-700">
                  Enable Automatic Payslip & Invoice Email Dispatch
                </label>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="email-from-name" className="text-sm font-medium text-slate-700">
                  Sender Display Name
                </label>
                <Input
                  id="email-from-name"
                  required
                  disabled={!canManage}
                  value={form.fromName}
                  onChange={(e) => setForm((p) => ({ ...p, fromName: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="email-from-addr" className="text-sm font-medium text-slate-700">
                  Sender Email Address
                </label>
                <Input
                  id="email-from-addr"
                  type="email"
                  placeholder="noreply@endowit.in"
                  disabled={!canManage}
                  value={form.fromEmail}
                  onChange={(e) => setForm((p) => ({ ...p, fromEmail: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="email-reply-to" className="text-sm font-medium text-slate-700">
                  Reply-To Email
                </label>
                <Input
                  id="email-reply-to"
                  type="email"
                  placeholder="accounts@endowit.in"
                  disabled={!canManage}
                  value={form.replyToEmail}
                  onChange={(e) => setForm((p) => ({ ...p, replyToEmail: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="email-secret" className="text-sm font-medium text-slate-700">
                  {form.provider === "resend" ? "Resend API Key" : "Bearer Token / Secret"}{" "}
                  <span className="font-normal text-slate-500">
                    ({config.secret_masked ? `Saved: ${config.secret_masked}` : "Not set"})
                  </span>
                </label>
                <Input
                  id="email-secret"
                  type="password"
                  placeholder="Leave blank to keep stored key"
                  disabled={!canManage}
                  value={form.apiSecret}
                  onChange={(e) => setForm((p) => ({ ...p, apiSecret: e.target.value }))}
                />
              </div>
              {form.provider === "webhook_relay" && (
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor="email-endpoint" className="text-sm font-medium text-slate-700">
                    HTTPS Webhook Relay Endpoint
                  </label>
                  <Input
                    id="email-endpoint"
                    type="url"
                    placeholder="https://n8n.example.com/webhook/send-document-email"
                    disabled={!canManage}
                    value={form.apiEndpoint}
                    onChange={(e) => setForm((p) => ({ ...p, apiEndpoint: e.target.value }))}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="flex items-center gap-1.5 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Env RESEND_API_KEY: {config.has_env_resend_key ? "Configured" : "Not configured in .env"}
              </span>
              {canManage && (
                <Button type="submit" disabled={saving}>
                  <Save className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  {saving ? "Saving..." : "Save Email Settings"}
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Document Email Delivery Logs ({logs.length})</CardTitle>
          <CardDescription>
            Idempotent delivery history for finalized monthly Payslip PDFs and Student Invoices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="text-sm text-slate-500">No payslip or invoice emails dispatched yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Document</th>
                    <th className="py-2 pr-3">Recipient</th>
                    <th className="py-2 pr-3">Provider</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Attempts / Time</th>
                    <th className="py-2 pr-3">Details</th>
                    <th className="py-2 text-right">Retry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-3 font-medium text-slate-900">
                        <span className="uppercase">{log.document_type}</span> ·{" "}
                        <span className="font-mono">{log.document_number ?? log.document_id.slice(0, 8)}</span>
                      </td>
                      <td className="py-2 pr-3">
                        <div className="text-slate-900">{log.recipient_name ?? "—"}</div>
                        <div className="text-slate-500">{log.recipient_email ?? "Missing email"}</div>
                      </td>
                      <td className="py-2 pr-3 font-mono text-slate-600">{log.provider}</td>
                      <td className="py-2 pr-3">
                        <StatusBadge status={log.status} />
                      </td>
                      <td className="py-2 pr-3 text-slate-600">
                        {log.attempts}x · <DateTimeText value={log.sent_at ?? log.last_attempt_at} mode="datetime" />
                      </td>
                      <td className="max-w-xs truncate py-2 pr-3 text-rose-600">
                        {log.error_message ?? (log.provider_message_id ? `ID: ${log.provider_message_id}` : "—")}
                      </td>
                      <td className="py-2 text-right">
                        {log.status !== "sent" && log.document_type === "payslip" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={retryingId === log.id}
                            onClick={() => handleRetry(log.id)}
                          >
                            <RefreshCw className="mr-1 h-3 w-3" aria-hidden="true" />
                            {retryingId === log.id ? "..." : "Retry"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
