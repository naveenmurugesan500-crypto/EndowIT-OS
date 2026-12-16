import { AssetSettingsClient } from "@/components/assets/AssetSettingsClient";
import { listAssetSettings } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetSettingsPage() {
  const data = await listAssetSettings();
  return (
    <AssetSettingsClient
      categories={data.categories}
      canManageSettings={data.canManageSettings}
    />
  );
}
