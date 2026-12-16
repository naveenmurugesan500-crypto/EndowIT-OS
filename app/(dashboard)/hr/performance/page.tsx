import { PerformanceClient } from "@/components/hr/PerformanceClient";
import { listPerformanceData } from "@/modules/hr/operations/queries";

export const dynamic = "force-dynamic";

export default async function HrPerformancePage() {
  const data = await listPerformanceData();
  return (
    <PerformanceClient
      actorId={data.actorId}
      cycles={data.cycles}
      reviews={data.reviews}
      employees={data.employees}
      canManage={data.canManage}
    />
  );
}
