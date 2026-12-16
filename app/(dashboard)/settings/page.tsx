import Link from "next/link";
import {
  Building2,
  Code2,
  FileClock,
  Mail,
  Palette,
  Plug,
  Shield,
  SlidersHorizontal,
  Users,
  Webhook,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";

export default async function SettingsHubPage() {
  const user = await requireAuth();

  const items = [
    {
      title: "Appearance & Customization",
      description: "Personalize light/dark theme, accent color, font size, density, INR format, and widgets.",
      href: "/settings/appearance",
      icon: Palette,
      visible: true,
    },
    {
      title: "General Settings",
      description: "Legal entity name, GSTIN, PAN, billing address, invoice terms, and timezone.",
      href: "/settings/general",
      icon: Building2,
      visible: hasAnyPermission(user, ["settings.general.manage", "settings:manage_roles"]),
    },
    {
      title: "Users & Staff Accounts",
      description: "Provision staff accounts, assign branch access, and update user status.",
      href: "/settings/users",
      icon: Users,
      visible: hasPermission(user, "users:read"),
    },
    {
      title: "Roles & Permission Matrix",
      description: "Configure module-wise and action-wise RBAC access across all 9 academy roles.",
      href: "/settings/roles",
      icon: Shield,
      visible: hasPermission(user, "settings:manage_roles"),
    },
    {
      title: "Integrations",
      description: "Configure Meta Lead Ads, Google Ads, Website Lead Capture, n8n, and WhatsApp.",
      href: "/settings/integrations",
      icon: Plug,
      visible: hasAnyPermission(user, [
        "settings.integrations.view",
        "marketing.integrations.view",
      ]),
    },
    {
      title: "API & Webhooks",
      description: "Manage outbound event subscriptions, HMAC secrets, and webhook replay logs.",
      href: "/settings/webhooks",
      icon: Webhook,
      visible: hasAnyPermission(user, [
        "settings.integrations.view",
        "marketing.webhooks.view",
        "automation:manage",
      ]),
    },
    {
      title: "Notifications & Email",
      description: "Configure server-side Resend or Relay SMTP/API email delivery and retry logs.",
      href: "/settings/notifications",
      icon: Mail,
      visible: hasAnyPermission(user, [
        "settings.notifications.manage",
        "settings:manage_roles",
      ]),
    },
    {
      title: "Developer Tools",
      description: "Inspect API endpoint schemas, webhook signatures, and environment readiness.",
      href: "/settings/developer",
      icon: Code2,
      visible: hasAnyPermission(user, ["settings.developer.view", "settings:manage_roles"]),
    },
    {
      title: "Security & Audit Logs",
      description: "Inspect immutable actor, sensitive PII reveal, RBAC, and finance audit history.",
      href: "/settings/audit-logs",
      icon: FileClock,
      visible: hasPermission(user, "audit:read"),
    },
    {
      title: "System Configuration",
      description: "Quick links to module configuration: Finance GST/Periods, HR Org, Asset & Marketing config.",
      href: "/settings/system",
      icon: SlidersHorizontal,
      visible: hasAnyPermission(user, [
        "settings.general.manage",
        "settings:manage_roles",
        "marketing.settings.manage",
        "assets.settings.manage",
      ]),
    },
  ].filter((item) => item.visible);

  return (
    <div>
      <PageHeader
        title="Administration & Settings"
        description={`Signed in as ${user.fullName} (${user.roleName}) · Currency: INR (₹) · Timezone: Asia/Kolkata`}
      />

      {items.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-slate-500" aria-hidden="true" />
              Account Overview
            </CardTitle>
            <CardDescription>
              Your role ({user.roleName}) does not include administrative settings permissions.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-slate-600">
            Contact an Academy Admin if you require access to system configuration.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className="group block">
                <Card className="h-full transition-colors group-hover:border-blue-300">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base group-hover:text-blue-700">
                      <Icon className="h-4 w-4 text-blue-600" aria-hidden="true" />
                      {item.title}
                    </CardTitle>
                    <CardDescription>{item.description}</CardDescription>
                  </CardHeader>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
