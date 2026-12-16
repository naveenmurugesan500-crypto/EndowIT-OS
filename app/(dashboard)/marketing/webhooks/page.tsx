import { redirect } from "next/navigation";
import { WebhooksClient } from "@/components/marketing/WebhooksClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listWebhooksAndEventsData } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function MarketingWebhooksPage(context: {
  searchParams: Promise<{ provider?: string; status?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.webhooks.view")) redirect("/dashboard");

  const sp = await context.searchParams;
  const data = await listWebhooksAndEventsData({
    provider: sp.provider ?? "all",
    status: sp.status ?? "all",
  });
  return (
    <WebhooksClient
      {...data}
      canManage={hasPermission(user, "marketing.webhooks.manage")}
    />
  );
}
