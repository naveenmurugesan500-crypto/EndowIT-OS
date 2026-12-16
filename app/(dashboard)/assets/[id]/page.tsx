import { notFound } from "next/navigation";
import { AssetDetailClient } from "@/components/assets/AssetDetailClient";
import { getAssetDetail } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetDetailPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  const detail = await getAssetDetail(id);
  if (!detail) {
    notFound();
  }

  return (
    <AssetDetailClient
      asset={detail.asset}
      assignments={detail.assignments}
      transfers={detail.transfers}
      maintenance={detail.maintenance}
      documents={detail.documents}
      activities={detail.activities}
      bankAccounts={detail.bankAccounts}
      canEdit={detail.canEdit}
      canArchive={detail.canArchive}
      canPostFinance={detail.canPostFinance}
    />
  );
}
