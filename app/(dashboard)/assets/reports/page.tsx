import { AssetReportsClient } from "@/components/assets/AssetReportsClient";
import { getAssetDashboardAndReportsData } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetReportsPage() {
  const data = await getAssetDashboardAndReportsData();
  return (
    <AssetReportsClient
      kpis={data.kpis}
      categoryBreakdown={data.categoryBreakdown}
      branchBreakdown={data.branchBreakdown}
      departmentBreakdown={data.departmentBreakdown}
    />
  );
}
