import { redirect } from "next/navigation";
import { MarketingDashboardClient } from "@/components/marketing/MarketingDashboardClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getMarketingDashboardData } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function MarketingDashboardPage(context: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.dashboard.view")) redirect("/dashboard");

  const sp = await context.searchParams;
  const data = await getMarketingDashboardData({
    preset: sp.preset,
    from: sp.from,
    to: sp.to,
  });

  return <MarketingDashboardClient {...data} />;
}
