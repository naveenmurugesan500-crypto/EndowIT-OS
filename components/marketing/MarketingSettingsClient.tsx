"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck } from "lucide-react";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { MarketingNavTabs } from "@/components/marketing/MarketingNavTabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { saveWhatsappTemplateAction } from "@/modules/marketing/actions";
import type { MarketingIntegrationPublic } from "@/modules/marketing/queries";

export function MarketingSettingsClient({
  templates,
  integrations,
  canManage,
}: {
  templates: Array<Record<string, unknown>>;
  integrations: MarketingIntegrationPublic[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [tplName, setTplName] = React.useState("");
  const [tplCategory, setTplCategory] = React.useState("utility");
  const [tplStatus, setTplStatus] = React.useState("approved");
  const [tplBody, setTplBody] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ ok: boolean; text: string } | null>(null);

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await saveWhatsappTemplateAction({
      templateName: tplName,
      category: tplCategory,
      status: tplStatus,
      bodyPreview: tplBody,
      languageCode: "en",
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setOpen(false);
    setTplName("");
    setTplBody("");
    setFeedback({ ok: true, text: `WhatsApp template "${res.data.templateName}" saved.` });
    router.refresh();
  };

  return (
    <div>
      <PageHeader
        title="Marketing Platform Settings"
        description="Official WhatsApp approved message templates, data safety controls & credential compliance."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" />
              Register WhatsApp Template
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">
              Approved WhatsApp Cloud API Templates
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {templates.map((t) => (
              <div key={String(t.id)} className="rounded-lg border p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-slate-900">
                    {String(t.template_name)}
                  </span>
                  <StatusBadge status={String(t.status)} />
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Category: {String(t.category)} · Lang: {String(t.language_code)}
                </div>
                <p className="mt-1.5 text-slate-700">{String(t.body_preview)}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Security, Attribution &amp; Privacy Guardrails
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-slate-700">
            <div className="rounded-lg bg-slate-50 p-3">
              <strong>Single CRM Master Rule:</strong> All marketing leads flow into{" "}
              <code>public.leads</code> with normalized +91 phones and immutable{" "}
              <code>initial_source_id</code> / <code>initial_campaign_id</code>.
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <strong>Server-Only Credentials:</strong> OAuth secrets and tokens are stripped from all UI queries ({integrations.length} channels monitored).
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <strong>Opt-In Compliance:</strong> Outbound WhatsApp templates automatically skip leads where <code>whatsapp_opt_in = false</code> or <code>STOP</code> was received.
            </div>
          </CardContent>
        </Card>
      </div>

      <ModalDialog open={open} onClose={() => setOpen(false)} title="Register WhatsApp Template">
        <form onSubmit={handleSaveTemplate} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Meta Approved Template Name *</label>
            <Input required value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="batch_orientation_welcome" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
              >
                <option value="utility">Utility</option>
                <option value="marketing">Marketing</option>
                <option value="authentication">Authentication</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Approval Status</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={tplStatus}
                onChange={(e) => setTplStatus(e.target.value)}
              >
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
                <option value="paused">Paused</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Template Body Preview *</label>
            <textarea
              required
              rows={4}
              className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              placeholder="Hi {{1}}, welcome to EndowIT Academy..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save Template"}</Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
