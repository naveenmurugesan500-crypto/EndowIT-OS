import { PeriodsClient } from "@/components/finance/PeriodsClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listFinancialPeriods } from "@/modules/finance/accounts/queries";

export default async function FinancePeriodsPage() {
  const user = await requireAnyPermission([
    "finance.periods.manage",
    "finance.accounts.view",
    "finance.reports.view",
  ]);

  const periods = await listFinancialPeriods();

  return (
    <PeriodsClient
      periods={periods}
      canManage={hasPermission(user, "finance.periods.manage")}
    />
  );
}
