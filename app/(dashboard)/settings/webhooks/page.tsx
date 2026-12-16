import { redirect } from "next/navigation";
import { WebhooksClient } from "@/components/marketing/WebhooksClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { listWebhooksAndEventsData } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function SettingsWebhooksPage(context: {
  searchParams: Promise<{ provider?: string; status?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (
    !hasAnyPermission(user, [
      "settings.integrations.view",
      "marketing.webhooks.view",
      "automation:manage",
      "settings:manage_roles",
    ])
  ) {
    redirect("/settings");
  }

  const sp = await context.searchParams;
  const data = await listWebhooksAndEventsData({
    provider: sp.provider ?? "all",
    status: sp.status ?? "all",
  });
  return (
    <WebhooksClient
      {...data}
      canManage={hasAnyPermission(user, [
        "settings.integrations.manage",
        "marketing.webhooks.manage",
        "automation:manage",
      ])}
    />
  );
}
