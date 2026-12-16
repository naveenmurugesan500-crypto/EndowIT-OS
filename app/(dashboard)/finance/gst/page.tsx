import { GstClient } from "@/components/finance/GstClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listFinancialPeriods } from "@/modules/finance/accounts/queries";
import { listGstBranchSummaries } from "@/modules/finance/reports/queries";

export default async function FinanceGstPage() {
  const user = await requireAnyPermission([
    "finance.gst.view",
    "finance.reports.view",
  ]);

  const [rows, periods] = await Promise.all([
    listGstBranchSummaries(),
    listFinancialPeriods(),
  ]);

  return (
    <GstClient
      rows={rows}
      periods={periods}
      canManageGst={hasPermission(user, "finance.gst.manage")}
      canManagePeriods={hasPermission(user, "finance.periods.manage")}
      canExport={hasPermission(user, "finance.reports.export")}
    />
  );
}
