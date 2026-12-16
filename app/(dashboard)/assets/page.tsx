import { AssetDashboardClient } from "@/components/assets/AssetDashboardClient";
import { getAssetDashboardAndReportsData } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetsDashboardPage() {
  const data = await getAssetDashboardAndReportsData();
  return (
    <AssetDashboardClient
      kpis={data.kpis}
      recentlyAssigned={data.recentlyAssigned}
      recentlyReturned={data.recentlyReturned}
      recentMaintenance={data.recentMaintenance}
    />
  );
}
