"use client";

import Link from "next/link";
import { ArrowRight, Globe, MessageCircle, Share2, ShieldCheck, Workflow } from "lucide-react";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { MarketingNavTabs } from "@/components/marketing/MarketingNavTabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MarketingIntegrationPublic } from "@/modules/marketing/queries";

const PROVIDER_META: Record<
  string,
  { slug: string; summary: string; icon: typeof Globe }
> = {
  meta: {
    slug: "meta",
    summary: "Facebook & Instagram Lead Ads via Meta Graph API & leadgen webhooks.",
    icon: Share2,
  },
  google_ads: {
    slug: "google",
    summary: "Google Ads campaign, ad group, spend, clicks, and conversion synchronization.",
    icon: Globe,
  },
  website: {
    slug: "website",
    summary: "Validated public course enquiry capture endpoint with rate limiting & UTM tracking.",
    icon: Globe,
  },
  n8n: {
    slug: "n8n",
    summary: "HMAC-SHA256 outbound triggers & authenticated inbound workflow ingestion.",
    icon: Workflow,
  },
  whatsapp: {
    slug: "whatsapp",
    summary: "Official Meta WhatsApp Business Cloud API templates, opt-in guard & delivery status.",
    icon: MessageCircle,
  },
};

export function IntegrationsHubClient({
  integrations,
}: {
  integrations: MarketingIntegrationPublic[];
}) {
  return (
    <div>
      <PageHeader
        title="Marketing Integrations Hub"
        description="Server-side API credentials, webhook signature guards, and channel synchronization health."
      />

      <MarketingNavTabs />

      <div className="mb-4 flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-900">
        <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600" />
        <span>
          All OAuth tokens, App Secrets, and API keys are stored encrypted/server-side only and masked in browser responses.
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {integrations.map((item) => {
          const meta = PROVIDER_META[item.provider] ?? {
            slug: item.provider,
            summary: "",
            icon: Globe,
          };
          const Icon = meta.icon;
          return (
            <Card key={item.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
                      <Icon className="h-4 w-4" />
                    </div>
                    <CardTitle className="text-sm font-semibold">{item.display_name}</CardTitle>
                  </div>
                  <StatusBadge status={item.status} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-slate-600">{meta.summary}</p>
                <div className="space-y-1 rounded-md bg-slate-50 p-2.5 text-[11px] text-slate-600">
                  <div>
                    <span className="font-medium text-slate-800">Masked Credential: </span>
                    {item.secret_masked ?? "Not configured"}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Last Sync: </span>
                    {item.last_sync_at ? (
                      <DateTimeText value={item.last_sync_at} mode="datetime" />
                    ) : (
                      "Never"
                    )}
                  </div>
                  {item.token_expires_at ? (
                    <div>
                      <span className="font-medium text-slate-800">Token Expires: </span>
                      <DateTimeText value={item.token_expires_at} mode="date" />
                    </div>
                  ) : null}
                  {item.last_error ? (
                    <div className="text-rose-600">
                      <span className="font-medium">Last Error: </span>
                      {item.last_error}
                    </div>
                  ) : null}
                </div>
                <Link href={`/marketing/integrations/${meta.slug}`} className="block">
                  <Button variant="outline" size="sm" className="w-full justify-between">
                    Configure &amp; Inspect
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
