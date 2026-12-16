import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, Landmark, Megaphone, Package, SlidersHorizontal, Users } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";

export const dynamic = "force-dynamic";

export default async function SettingsSystemPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (
    !hasAnyPermission(user, [
      "settings.general.manage",
      "settings:manage_roles",
      "marketing.settings.manage",
      "assets.settings.manage",
      "finance.gst.manage",
      "hr.organization.manage",
    ])
  ) {
    redirect("/settings");
  }

  const cards = [
    {
      title: "Company Profile & Invoice Terms",
      description: "Legal entity details, GSTIN, PAN, and default billing terms.",
      href: "/settings/general",
      icon: Building2,
      visible: hasAnyPermission(user, ["settings.general.manage", "settings:manage_roles"]),
    },
    {
      title: "Marketing Templates & Auto-Rules Config",
      description: "WhatsApp message templates, auto-assignment rules, and UTM attribution defaults.",
      href: "/marketing/settings",
      icon: Megaphone,
      visible: hasPermission(user, "marketing.settings.manage"),
    },
    {
      title: "Asset Categories & Warranty Alerts",
      description: "Manage academy equipment categories and warranty alert thresholds.",
      href: "/assets/settings",
      icon: Package,
      visible: hasPermission(user, "assets.settings.manage"),
    },
    {
      title: "Finance GST & Accounting Periods",
      description: "Configure branch GSTIN, SAC codes, and accounting fiscal periods.",
      href: "/finance/gst",
      icon: Landmark,
      visible: hasPermission(user, "finance.gst.view"),
    },
    {
      title: "HR Departments, Shifts & Policies",
      description: "Manage departments, designations, work shifts, and holiday calendars.",
      href: "/hr/organization",
      icon: Users,
      visible: hasPermission(user, "hr.organization.view"),
    },
  ].filter((c) => c.visible);

  return (
    <div className="space-y-6">
      <PageHeader
        title="System & Module Configuration"
        description="Central launchpad for module-level operational policies and statutory defaults."
      />

      {cards.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="h-4 w-4 text-slate-500" aria-hidden="true" />
              No Module Settings Available
            </CardTitle>
            <CardDescription>Contact an Academy Admin for system configuration access.</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <Link key={c.href} href={c.href} className="group block">
                <Card className="h-full transition-colors group-hover:border-blue-300">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base group-hover:text-blue-700">
                      <Icon className="h-4 w-4 text-blue-600" aria-hidden="true" />
                      {c.title}
                    </CardTitle>
                    <CardDescription>{c.description}</CardDescription>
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
