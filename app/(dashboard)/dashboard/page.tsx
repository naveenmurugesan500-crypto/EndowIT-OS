import { DashboardOverview } from "@/components/dashboard/DashboardOverview";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireAuth } from "@/lib/auth/session";
import { formatISTDateTime } from "@/lib/utils/date";
import { getDashboardMetrics } from "@/modules/dashboard/queries";

export default async function DashboardPage() {
  const user = await requireAuth();
  const metrics = await getDashboardMetrics(user);

  return (
    <div>
      <PageHeader
        title={`Welcome, ${user.fullName}`}
        description={`${user.roleName} · ${formatISTDateTime(new Date())}`}
      />
      <DashboardOverview metrics={metrics} roleName={user.roleName} />
    </div>
  );
}
