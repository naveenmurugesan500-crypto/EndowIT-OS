import { AssetTransfersClient } from "@/components/assets/AssetTransfersClient";
import { listAssetTransfersData } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetTransfersPage() {
  const data = await listAssetTransfersData();
  return (
    <AssetTransfersClient
      transfers={data.transfers}
      assets={data.assets}
      branches={data.branches}
      departments={data.departments}
      employees={data.employees}
      canManage={data.canManage}
    />
  );
}
