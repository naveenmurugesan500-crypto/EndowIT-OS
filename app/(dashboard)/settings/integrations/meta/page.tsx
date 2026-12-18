import { redirect } from "next/navigation";
import { IntegrationDetailClient } from "@/components/marketing/IntegrationDetailClient";
import { MetaMultiPageManager } from "@/components/marketing/MetaMultiPageManager";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { createClient } from "@/lib/supabase/server";
import type { MetaPageRow } from "@/modules/marketing/adapters/meta";
import { getIntegrationDetail } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function SettingsMetaIntegrationPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasAnyPermission(user, ["settings.integrations.view", "marketing.integrations.view"])) {
    redirect("/settings");
  }

  const supabase = await createClient();
  const [data, { data: pages }, { data: events }] = await Promise.all([
    getIntegrationDetail("meta"),
    supabase
      .from("meta_pages")
      .select(
        "id, page_id, page_name, token_last4, token_expires_at, ad_account_ids, is_active, connection_status, webhook_subscription_status, last_webhook_at, last_tested_at, last_error, created_at, updated_at"
      )
      .order("created_at", { ascending: true }),
    supabase
      .from("marketing_webhook_events")
      .select("id, page_id, external_event_id, status, error_message, received_at")
      .eq("provider", "meta")
      .order("received_at", { ascending: false })
      .limit(30),
  ]);

  const canManage = hasAnyPermission(user, [
    "settings.integrations.manage",
    "marketing.integrations.manage",
  ]);

  return (
    <div className="space-y-6">
      <MetaMultiPageManager
        pages={(pages ?? []) as MetaPageRow[]}
        webhookEvents={events ?? []}
        canManage={canManage}
      />
      <IntegrationDetailClient provider="meta" {...data} canManage={canManage} />
    </div>
  );
}
