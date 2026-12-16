import { AssetAssignmentsClient } from "@/components/assets/AssetAssignmentsClient";
import { listAssetAssignmentsData } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetAssignmentsPage() {
  const data = await listAssetAssignmentsData();
  return (
    <AssetAssignmentsClient
      actorId={data.actorId}
      assignments={data.assignments}
      availableAssets={data.availableAssets}
      employees={data.employees}
      canManage={data.canManage}
    />
  );
}
