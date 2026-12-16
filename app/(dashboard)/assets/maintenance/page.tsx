import { AssetMaintenanceClient } from "@/components/assets/AssetMaintenanceClient";
import { listAssetMaintenanceData } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetMaintenancePage() {
  const data = await listAssetMaintenanceData();
  return (
    <AssetMaintenanceClient
      tickets={data.tickets}
      assets={data.assets}
      bankAccounts={data.bankAccounts}
      canManage={data.canManage}
      canPostFinance={data.canPostFinance}
    />
  );
}
