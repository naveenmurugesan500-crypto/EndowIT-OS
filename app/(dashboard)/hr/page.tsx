import { HrAnalyticsClient } from "@/components/hr/HrAnalyticsClient";
import { getHrAnalyticsData } from "@/modules/hr/operations/queries";

export const dynamic = "force-dynamic";

export default async function HrOverviewPage() {
  const data = await getHrAnalyticsData();
  return <HrAnalyticsClient mode="overview" {...data} />;
}
