"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, Play, RefreshCw, Save, Send, ShieldAlert } from "lucide-react";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { MarketingNavTabs } from "@/components/marketing/MarketingNavTabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  saveIntegrationConfigAction,
  sendWhatsappTemplateAction,
  syncProviderCampaignsAction,
  testIntegrationAction,
  testSimulatedLeadCaptureAction,
} from "@/modules/marketing/actions";
import type { MarketingIntegrationPublic } from "@/modules/marketing/queries";
import { N8N_EVENT_CATALOG, N8N_EXAMPLE_WORKFLOWS } from "@/modules/marketing/constants";

interface DetailProps {
  provider: "meta" | "google_ads" | "website" | "n8n" | "whatsapp";
  integration: MarketingIntegrationPublic;
  branches: Array<{ id: string; name: string }>;
  webhookEvents: Array<Record<string, unknown>>;
  subscriptions?: Array<Record<string, unknown>>;
  automationLogs?: Array<Record<string, unknown>>;
  whatsappTemplates?: Array<Record<string, unknown>>;
  whatsappMessages?: Array<Record<string, unknown>>;
  leadsForWaTest?: Array<{
    id: string;
    lead_code: string;
    full_name: string;
    whatsapp_opt_in: boolean;
  }>;
  canManage: boolean;
}

export function IntegrationDetailClient({
  provider,
  integration,
  branches,
  webhookEvents,
  whatsappTemplates = [],
  whatsappMessages = [],
  leadsForWaTest = [],
  canManage,
}: DetailProps) {
  const router = useRouter();
  const cfg = integration.config ?? {};
  const [saving, setSaving] = React.useState(false);
  const [busyAction, setBusyAction] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [activeWorkflowIdx, setActiveWorkflowIdx] = React.useState(0);

  // Meta fields
  const [metaVersion, setMetaVersion] = React.useState(String(cfg.graph_api_version ?? "v21.0"));
  const [metaPageId, setMetaPageId] = React.useState(String(cfg.page_id ?? ""));
  const [metaPageName, setMetaPageName] = React.useState(String(cfg.page_name ?? ""));
  const [metaAdAccountId, setMetaAdAccountId] = React.useState(String(cfg.ad_account_id ?? ""));
  const [metaTokenExpiresAt, setMetaTokenExpiresAt] = React.useState(
    integration.token_expires_at ? integration.token_expires_at.slice(0, 10) : ""
  );
  const [metaAccessToken, setMetaAccessToken] = React.useState("");
  const [metaAppSecret, setMetaAppSecret] = React.useState("");
  const [metaVerifyToken, setMetaVerifyToken] = React.useState("");

  // Google Ads fields
  const [googleVersion, setGoogleVersion] = React.useState(String(cfg.api_version ?? "v18"));
  const [googleCustomerId, setGoogleCustomerId] = React.useState(String(cfg.customer_id ?? ""));
  const [googleManagerId, setGoogleManagerId] = React.useState(String(cfg.manager_account_id ?? ""));
  const [googleDevToken, setGoogleDevToken] = React.useState("");
  const [googleClientId, setGoogleClientId] = React.useState("");
  const [googleClientSecret, setGoogleClientSecret] = React.useState("");
  const [googleRefreshToken, setGoogleRefreshToken] = React.useState("");

  // Website fields
  const [webRateLimit, setWebRateLimit] = React.useState(String(cfg.rate_limit_per_min ?? 60));
  const [webRequireKey, setWebRequireKey] = React.useState(Boolean(cfg.require_api_key));
  const [webDefaultBranch, setWebDefaultBranch] = React.useState(String(cfg.default_branch_id ?? ""));
  const [webPublicKey, setWebPublicKey] = React.useState("");

  // n8n fields
  const [n8nBaseUrl, setN8nBaseUrl] = React.useState(String(cfg.base_webhook_url ?? ""));
  const [n8nTimeout, setN8nTimeout] = React.useState(String(cfg.timeout_ms ?? 8000));
  const [n8nSigningSecret, setN8nSigningSecret] = React.useState("");
  const [n8nInboundKey, setN8nInboundKey] = React.useState("");

  // WhatsApp fields
  const [waVersion, setWaVersion] = React.useState(String(cfg.graph_api_version ?? "v21.0"));
  const [waPhoneId, setWaPhoneId] = React.useState(String(cfg.phone_number_id ?? ""));
  const [waWabaId, setWaWabaId] = React.useState(String(cfg.waba_id ?? ""));
  const [waAccessToken, setWaAccessToken] = React.useState("");
  const [waVerifyToken, setWaVerifyToken] = React.useState("");

  // WhatsApp send template test form
  const [waLeadId, setWaLeadId] = React.useState(leadsForWaTest[0]?.id ?? "");
  const [waTemplateName, setWaTemplateName] = React.useState(
    String(whatsappTemplates[0]?.template_name ?? "welcome_enquiry")
  );

  // Meta / Website simulated capture form
  const [simName, setSimName] = React.useState("");
  const [simPhone, setSimPhone] = React.useState("");
  const [simEmail, setSimEmail] = React.useState("");
  const [simCourse, setSimCourse] = React.useState("");
  const [simCampaign, setSimCampaign] = React.useState("");

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    let payload: Record<string, unknown> = {};
    if (provider === "meta") {
      payload = {
        graphApiVersion: metaVersion,
        pageId: metaPageId,
        pageName: metaPageName,
        adAccountId: metaAdAccountId,
        tokenExpiresAt: metaTokenExpiresAt,
        accessToken: metaAccessToken,
        appSecret: metaAppSecret,
        verifyToken: metaVerifyToken,
      };
    } else if (provider === "google_ads") {
      payload = {
        apiVersion: googleVersion,
        customerId: googleCustomerId,
        managerAccountId: googleManagerId,
        developerToken: googleDevToken,
        oauthClientId: googleClientId,
        oauthClientSecret: googleClientSecret,
        refreshToken: googleRefreshToken,
      };
    } else if (provider === "website") {
      payload = {
        rateLimitPerMin: Number(webRateLimit),
        requireApiKey: webRequireKey,
        defaultBranchId: webDefaultBranch || null,
        publicApiKey: webPublicKey,
      };
    } else if (provider === "n8n") {
      payload = {
        baseWebhookUrl: n8nBaseUrl,
        timeoutMs: Number(n8nTimeout),
        signingSecret: n8nSigningSecret,
        inboundApiKey: n8nInboundKey,
      };
    } else if (provider === "whatsapp") {
      payload = {
        graphApiVersion: waVersion,
        phoneNumberId: waPhoneId,
        wabaId: waWabaId,
        accessToken: waAccessToken,
        verifyToken: waVerifyToken,
      };
    }

    const res = await saveIntegrationConfigAction({ provider, payload });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setFeedback({
      ok: true,
      text: `Configuration saved cleanly (Status: ${res.data.status}, Secret: ${res.data.secretMasked ?? "none"}).`,
    });
    setMetaAccessToken("");
    setMetaAppSecret("");
    setMetaVerifyToken("");
    setGoogleDevToken("");
    setGoogleClientId("");
    setGoogleClientSecret("");
    setGoogleRefreshToken("");
    setWebPublicKey("");
    setN8nSigningSecret("");
    setN8nInboundKey("");
    setWaAccessToken("");
    setWaVerifyToken("");
    router.refresh();
  };

  const handleTest = async () => {
    setBusyAction(true);
    setFeedback(null);
    const res = await testIntegrationAction({ provider });
    setBusyAction(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setFeedback({ ok: true, text: `[${res.data.mode}] ${res.data.message}` });
    router.refresh();
  };

  const handleSync = async () => {
    if (provider !== "meta" && provider !== "google_ads") return;
    setBusyAction(true);
    setFeedback(null);
    const res = await syncProviderCampaignsAction(provider);
    setBusyAction(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setFeedback({ ok: true, text: `[${res.data.mode}] ${res.data.message}` });
    router.refresh();
  };

  const handleSimulateCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (provider !== "meta" && provider !== "website") return;
    setBusyAction(true);
    setFeedback(null);
    const res = await testSimulatedLeadCaptureAction({
      provider,
      fullName: simName,
      phone: simPhone,
      email: simEmail,
      interestedCourse: simCourse,
      campaignName: simCampaign,
      utmCampaign: simCampaign,
    });
    setBusyAction(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setFeedback({
      ok: true,
      text: `Lead capture result: ${res.data.status.toUpperCase()} (${res.data.leadCode ?? res.data.leadId ?? ""}).`,
    });
    setSimName("");
    setSimPhone("");
    setSimEmail("");
    router.refresh();
  };

  const handleSendWhatsappTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waLeadId) {
      setFeedback({ ok: false, text: "Select an active lead first." });
      return;
    }
    setBusyAction(true);
    setFeedback(null);
    const res = await sendWhatsappTemplateAction({
      leadId: waLeadId,
      templateName: waTemplateName,
    });
    setBusyAction(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setFeedback({
      ok: true,
      text: `WhatsApp Dispatch Status: ${res.data.status}${res.data.reason ? ` (${res.data.reason})` : ""}`,
    });
    router.refresh();
  };

  const copyText = (txt: string) => {
    navigator.clipboard?.writeText(txt);
    setFeedback({ ok: true, text: "Copied snippet to clipboard." });
  };

  const websiteSnippet = `fetch("https://your-endowit-os-domain.vercel.app/api/marketing/capture", {
  method: "POST",
  headers: {
    "Content-Type": "application/json"${webRequireKey ? ',\n    "X-EndowIT-Api-Key": "<YOUR_PUBLIC_API_KEY>"' : ""}
  },
  body: JSON.stringify({
    fullName: form.fullName,
    phone: form.phone,
    email: form.email,
    interestedCourse: form.course,
    landingPage: window.location.href,
    referrer: document.referrer,
    utmSource: new URLSearchParams(window.location.search).get("utm_source") || "website",
    utmCampaign: new URLSearchParams(window.location.search).get("utm_campaign") || ""
  })
});`;

  return (
    <div>
      <PageHeader
        title={integration.display_name}
        description="Server-side integration settings, credentials masking, and live webhook testing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={integration.status} />
            {(provider === "meta" || provider === "google_ads") && canManage ? (
              <Button variant="outline" size="sm" disabled={busyAction} onClick={handleSync}>
                <RefreshCw className="h-4 w-4" />
                Sync Campaigns
              </Button>
            ) : null}
            {canManage ? (
              <Button variant="outline" size="sm" disabled={busyAction} onClick={handleTest}>
                <Play className="h-4 w-4" />
                Test Connection
              </Button>
            ) : null}
          </div>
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

      {integration.status === "disconnected" && provider === "google_ads" ? (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold">Google Ads API Disconnected</div>
            <p className="mt-0.5">
              Enter your Google Ads Customer ID, Developer Token, and OAuth2 Refresh Token to synchronize live campaign spend, clicks, and conversions. No sample metrics are fabricated while disconnected.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Configuration Form */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">
              Provider Settings &amp; Masked Secrets
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveConfig} className="space-y-4">
              {integration.secret_masked ? (
                <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  Saved Masked Secret: <span className="font-mono font-semibold">{integration.secret_masked}</span>
                </div>
              ) : null}

              {provider === "meta" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Graph API Version</label>
                      <Input value={metaVersion} onChange={(e) => setMetaVersion(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Token Expiry Date</label>
                      <Input type="date" value={metaTokenExpiresAt} onChange={(e) => setMetaTokenExpiresAt(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Facebook Page ID</label>
                      <Input value={metaPageId} onChange={(e) => setMetaPageId(e.target.value)} placeholder="1234567890" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Ad Account ID</label>
                      <Input value={metaAdAccountId} onChange={(e) => setMetaAdAccountId(e.target.value)} placeholder="act_123456789" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Page Display Name</label>
                    <Input value={metaPageName} onChange={(e) => setMetaPageName(e.target.value)} placeholder="EndowIT Academy Official" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Webhook Verify Token (leave blank to keep existing)</label>
                    <Input type="password" value={metaVerifyToken} onChange={(e) => setMetaVerifyToken(e.target.value)} placeholder="••••••••" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Meta App Secret (for X-Hub-Signature-256)</label>
                    <Input type="password" value={metaAppSecret} onChange={(e) => setMetaAppSecret(e.target.value)} placeholder="••••••••" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Page / System User Access Token</label>
                    <Input type="password" value={metaAccessToken} onChange={(e) => setMetaAccessToken(e.target.value)} placeholder="••••••••" />
                  </div>
                  <div className="rounded-md bg-slate-50 p-2.5 text-[11px] text-slate-600">
                    Webhook Callback URL: <span className="font-mono">/api/marketing/webhooks/meta</span>
                  </div>
                </>
              ) : null}

              {provider === "google_ads" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Google Ads API Version</label>
                      <Input value={googleVersion} onChange={(e) => setGoogleVersion(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Customer ID (without dashes ok)</label>
                      <Input value={googleCustomerId} onChange={(e) => setGoogleCustomerId(e.target.value)} placeholder="123-456-7890" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Manager Account (MCC) ID (Optional)</label>
                    <Input value={googleManagerId} onChange={(e) => setGoogleManagerId(e.target.value)} placeholder="999-888-7777" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Developer Token (server-side)</label>
                    <Input type="password" value={googleDevToken} onChange={(e) => setGoogleDevToken(e.target.value)} placeholder="••••••••" />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">OAuth Client ID</label>
                      <Input type="password" value={googleClientId} onChange={(e) => setGoogleClientId(e.target.value)} placeholder="••••••••" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">OAuth Client Secret</label>
                      <Input type="password" value={googleClientSecret} onChange={(e) => setGoogleClientSecret(e.target.value)} placeholder="••••••••" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">OAuth Refresh Token</label>
                    <Input type="password" value={googleRefreshToken} onChange={(e) => setGoogleRefreshToken(e.target.value)} placeholder="••••••••" />
                  </div>
                </>
              ) : null}

              {provider === "website" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Rate Limit (Requests / Minute / IP)</label>
                      <Input type="number" value={webRateLimit} onChange={(e) => setWebRateLimit(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Default Branch
                      </label>
                      <select
                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                        value={webDefaultBranch}
                        onChange={(e) => setWebDefaultBranch(e.target.value)}
                      >
                        <option value="">First Active Branch</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={webRequireKey}
                      onChange={(e) => setWebRequireKey(e.target.checked)}
                    />
                    Require X-EndowIT-Api-Key header on public POST /api/marketing/capture
                  </label>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Public Capture API Key (Optional)</label>
                    <Input type="password" value={webPublicKey} onChange={(e) => setWebPublicKey(e.target.value)} placeholder="••••••••" />
                  </div>
                </>
              ) : null}

              {provider === "n8n" ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Default n8n Outbound Webhook URL</label>
                    <Input value={n8nBaseUrl} onChange={(e) => setN8nBaseUrl(e.target.value)} placeholder="https://n8n.endowit.in/webhook/crm-events" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Request Timeout (ms)</label>
                    <Input type="number" value={n8nTimeout} onChange={(e) => setN8nTimeout(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">HMAC-SHA256 Signing Secret</label>
                    <Input type="password" value={n8nSigningSecret} onChange={(e) => setN8nSigningSecret(e.target.value)} placeholder="••••••••" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Inbound n8n API Key</label>
                    <Input type="password" value={n8nInboundKey} onChange={(e) => setN8nInboundKey(e.target.value)} placeholder="••••••••" />
                  </div>
                  <div className="rounded-md bg-slate-50 p-2.5 text-[11px] text-slate-600">
                    Inbound Webhook URL: <span className="font-mono">/api/marketing/webhooks/n8n</span>
                  </div>
                </>
              ) : null}

              {provider === "whatsapp" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Cloud API Version</label>
                      <Input value={waVersion} onChange={(e) => setWaVersion(e.target.value)} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Phone Number ID</label>
                      <Input value={waPhoneId} onChange={(e) => setWaPhoneId(e.target.value)} placeholder="1029384756" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">WABA Account ID</label>
                      <Input value={waWabaId} onChange={(e) => setWaWabaId(e.target.value)} placeholder="5566778899" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Webhook Verify Token</label>
                    <Input type="password" value={waVerifyToken} onChange={(e) => setWaVerifyToken(e.target.value)} placeholder="••••••••" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">WhatsApp System User Permanent Token</label>
                    <Input type="password" value={waAccessToken} onChange={(e) => setWaAccessToken(e.target.value)} placeholder="••••••••" />
                  </div>
                  <div className="rounded-md bg-slate-50 p-2.5 text-[11px] text-slate-600">
                    Delivery &amp; Opt-out Webhook: <span className="font-mono">/api/marketing/webhooks/whatsapp</span>
                  </div>
                </>
              ) : null}

              {canManage ? (
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? "Saving..." : "Save Configuration"}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>

        {/* Right: Provider-specific Tools / Documentation / Simulator */}
        <div className="space-y-6">
          {provider === "website" ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-semibold">Website Integration Snippet</CardTitle>
                <Button variant="outline" size="sm" onClick={() => copyText(websiteSnippet)}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy JS
                </Button>
              </CardHeader>
              <CardContent>
                <textarea
                  readOnly
                  rows={11}
                  value={websiteSnippet}
                  className="w-full rounded-md border border-slate-300 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-900"
                />
              </CardContent>
            </Card>
          ) : null}

          {provider === "meta" || provider === "website" ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">
                  Test Unified Lead Capture ({provider === "meta" ? "Mocked Meta Lead" : "Website Enquiry"})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSimulateCapture} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
                      <Input required value={simName} onChange={(e) => setSimName(e.target.value)} placeholder="Rohan Sharma" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Mobile (+91 or 10-digit)</label>
                      <Input required value={simPhone} onChange={(e) => setSimPhone(e.target.value)} placeholder="9876543210" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Email</label>
                      <Input type="email" value={simEmail} onChange={(e) => setSimEmail(e.target.value)} placeholder="rohan@example.com" />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">Course Keyword</label>
                      <Input value={simCourse} onChange={(e) => setSimCourse(e.target.value)} placeholder="Digital Marketing" />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">Campaign / UTM Campaign</label>
                    <Input value={simCampaign} onChange={(e) => setSimCampaign(e.target.value)} placeholder="dec-meta-admissions" />
                  </div>
                  <Button type="submit" size="sm" disabled={busyAction || !canManage}>
                    <Send className="h-3.5 w-3.5" />
                    Simulate Lead Capture
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {provider === "n8n" ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">
                  6 Example n8n Workflows &amp; Event Catalog
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {N8N_EVENT_CATALOG.map((ev) => (
                    <span key={ev} className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700">
                      {ev}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {N8N_EXAMPLE_WORKFLOWS.map((wf, idx) => (
                    <Button
                      key={wf.id}
                      type="button"
                      variant={activeWorkflowIdx === idx ? "default" : "outline"}
                      size="sm"
                      onClick={() => setActiveWorkflowIdx(idx)}
                    >
                      #{idx + 1}
                    </Button>
                  ))}
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <div className="text-xs font-semibold text-slate-900">
                    {N8N_EXAMPLE_WORKFLOWS[activeWorkflowIdx]?.title}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {N8N_EXAMPLE_WORKFLOWS[activeWorkflowIdx]?.description}
                  </div>
                  <textarea
                    readOnly
                    rows={7}
                    value={N8N_EXAMPLE_WORKFLOWS[activeWorkflowIdx]?.sampleJson ?? ""}
                    className="mt-2 w-full rounded-md border border-slate-300 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-900"
                  />
                </div>
              </CardContent>
            </Card>
          ) : null}

          {provider === "whatsapp" ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">
                  Send Official Template Message (Opt-In Enforced)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleSendWhatsappTest} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Target CRM Lead
                    </label>
                    <select
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                      value={waLeadId}
                      onChange={(e) => setWaLeadId(e.target.value)}
                    >
                      <option value="">-- Select Lead --</option>
                      {leadsForWaTest.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.lead_code} — {l.full_name} {l.whatsapp_opt_in ? "(Opted-in)" : "(Opted-out)"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Approved Template
                    </label>
                    <select
                      className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                      value={waTemplateName}
                      onChange={(e) => setWaTemplateName(e.target.value)}
                    >
                      {whatsappTemplates.map((t) => (
                        <option key={String(t.id)} value={String(t.template_name)}>
                          {String(t.template_name)} ({String(t.category)} · {String(t.status)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button type="submit" size="sm" disabled={busyAction}>
                    <Send className="h-3.5 w-3.5" />
                    Dispatch Cloud API Template
                  </Button>
                </form>

                <div className="border-t pt-3">
                  <div className="mb-2 text-xs font-semibold text-slate-800">
                    Recent WhatsApp Delivery Logs
                  </div>
                  {whatsappMessages.length === 0 ? (
                    <p className="text-xs text-slate-500">No WhatsApp messages dispatched yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {whatsappMessages.slice(0, 6).map((m) => (
                        <div key={String(m.id)} className="flex items-center justify-between text-xs">
                          <span>
                            {String(m.template_name)} · {String(m.recipient_phone_normalized)}
                          </span>
                          <StatusBadge status={String(m.status)} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Recent Provider Events</CardTitle>
            </CardHeader>
            <CardContent>
              {webhookEvents.length === 0 ? (
                <p className="text-xs text-slate-500">No events logged for {provider} yet.</p>
              ) : (
                <div className="space-y-2">
                  {webhookEvents.slice(0, 8).map((ev) => (
                    <div key={String(ev.id)} className="flex items-center justify-between border-b pb-2 text-xs last:border-0">
                      <div>
                        <span className="font-medium text-slate-800">{String(ev.event_type)}</span>
                        <div className="text-[11px] text-slate-500">
                          <DateTimeText value={String(ev.received_at)} mode="datetime" />
                        </div>
                      </div>
                      <StatusBadge status={String(ev.status)} />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
