import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasExplicitPiiKey } from "@/modules/settings/helpers";
import type { DocumentEmailLogRow } from "@/modules/notifications/email";

export async function listDocumentEmailLogs(limit = 50): Promise<DocumentEmailLogRow[]> {
  await requireAnyPermission([
    "settings.notifications.manage",
    "settings:manage_roles",
    "hr.payroll.view",
    "finance.invoices.view",
  ]);
  const supabase = await createClient();
  const { data } = await supabase
    .from("document_email_logs")
    .select("*")
    .order("last_attempt_at", { ascending: false })
    .limit(limit);

  return (data ?? []) as DocumentEmailLogRow[];
}

export async function getDeveloperDiagnostics() {
  await requireAnyPermission(["settings.developer.view", "settings:manage_roles"]);
  return {
    envStatus: {
      supabaseUrlConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      supabaseAnonConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
      n8nWebhookSecretConfigured: Boolean(process.env.N8N_WEBHOOK_SECRET?.trim()),
      piiEncryptionKeyExplicit: hasExplicitPiiKey(),
      resendApiKeyConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    },
    apiEndpoints: [
      {
        method: "POST",
        path: "/api/marketing/website-leads",
        auth: "Origin / Rate Limit / Optional Secret Header",
        purpose: "Public website enquiry & landing page lead capture into CRM",
      },
      {
        method: "GET/POST",
        path: "/api/marketing/webhooks/meta",
        auth: "Meta Verify Token & X-Hub-Signature-256 HMAC",
        purpose: "Meta Lead Ads verification challenge & leadgen webhook ingestion",
      },
      {
        method: "POST",
        path: "/api/marketing/webhooks/n8n",
        auth: "HMAC-SHA256 Signature (X-EndowIT-Signature)",
        purpose: "Inbound workflow automation callbacks from n8n",
      },
      {
        method: "GET",
        path: "/api/hr/payslips/[runId]/pdf",
        auth: "Authenticated Session (Self OR hr.payroll.view)",
        purpose: "Server-side finalized monthly Payslip PDF generation",
      },
      {
        method: "GET",
        path: "/api/finance/invoices/[invoiceId]/pdf",
        auth: "Authenticated Session (finance.invoices.view + Branch RLS)",
        purpose: "Server-side Tax Invoice PDF generation",
      },
    ],
  };
}
