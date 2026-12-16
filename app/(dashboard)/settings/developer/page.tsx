import { redirect } from "next/navigation";
import { Code2, KeyRound, Server, Webhook } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getDeveloperDiagnostics } from "@/modules/settings/queries";

export const dynamic = "force-dynamic";

export default async function SettingsDeveloperPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasAnyPermission(user, ["settings.developer.view", "settings:manage_roles"])) {
    redirect("/settings");
  }

  const diag = await getDeveloperDiagnostics();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Developer Tools & API Configuration"
        description="Internal API endpoints, runtime security posture checks (boolean only, zero secrets shown), and webhook guides."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { label: "Supabase URL", ok: diag.envStatus.supabaseUrlConfigured },
          { label: "Supabase Anon Key", ok: diag.envStatus.supabaseAnonConfigured },
          { label: "Service Role Key (Server)", ok: diag.envStatus.serviceRoleConfigured },
          { label: "n8n HMAC Secret", ok: diag.envStatus.n8nWebhookSecretConfigured },
          { label: "Explicit PII_ENCRYPTION_KEY", ok: diag.envStatus.piiEncryptionKeyExplicit },
          { label: "Resend API Key Env", ok: diag.envStatus.resendApiKeyConfigured },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="flex items-center justify-between p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <KeyRound className="h-4 w-4 text-slate-400" aria-hidden="true" />
                {item.label}
              </div>
              <Badge variant={item.ok ? "success" : "warning"}>
                {item.ok ? "Configured" : "Not Set"}
              </Badge>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Server className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Platform API Endpoints ({diag.apiEndpoints.length})
          </CardTitle>
          <CardDescription>Base URL: {diag.envStatus.appUrl}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Method</th>
                  <th className="py-2 pr-3">Route</th>
                  <th className="py-2 pr-3">Authentication / Guard</th>
                  <th className="py-2">Purpose</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {diag.apiEndpoints.map((ep) => (
                  <tr key={ep.path}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-blue-700">
                      {ep.method}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-900">{ep.path}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{ep.auth}</td>
                    <td className="py-2.5 text-slate-600">{ep.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Webhook className="h-4 w-4 text-blue-600" aria-hidden="true" />
            HMAC Webhook Signing & Website Capture Reference
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-slate-600">
          <p className="flex items-center gap-1.5">
            <Code2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
            All outbound n8n webhook deliveries include <code>X-EndowIT-Signature</code> (HMAC-SHA256 hex digest of raw JSON payload).
          </p>
          <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">
{`POST ${diag.envStatus.appUrl}/api/marketing/website-leads
Content-Type: application/json

{
  "fullName": "Prospective Student",
  "phone": "9876543210",
  "email": "student@example.com",
  "interestedCourseCode": "FSWD",
  "utmSource": "website",
  "utmCampaign": "academy_landing_2026"
}`}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
