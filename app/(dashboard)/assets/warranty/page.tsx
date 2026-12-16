import { AssetWarrantyClient } from "@/components/assets/AssetWarrantyClient";
import { listWarrantyAlertsData } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetWarrantyPage() {
  const data = await listWarrantyAlertsData();
  return (
    <AssetWarrantyClient
      todayIst={data.todayIst}
      expired={data.expired}
      expiring30={data.expiring30}
      expiring60={data.expiring60}
      allTracked={data.allTracked}
    />
  );
}
