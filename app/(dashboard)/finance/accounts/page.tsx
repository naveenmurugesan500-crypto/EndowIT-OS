import { AccountsClient } from "@/components/finance/AccountsClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import {
  listChartOfAccounts,
  listFinancialPeriods,
} from "@/modules/finance/accounts/queries";

export default async function FinanceAccountsPage() {
  const user = await requireAnyPermission([
    "finance.accounts.view",
    "finance.reports.view",
    "finance:read",
  ]);

  const [accounts, periods] = await Promise.all([
    listChartOfAccounts(),
    listFinancialPeriods(),
  ]);

  const openPeriodCount = periods.filter((p) => p.status === "open").length;

  return (
    <AccountsClient
      accounts={accounts}
      openPeriodCount={openPeriodCount}
      canManage={hasPermission(user, "finance.accounts.manage")}
      canManagePeriods={hasPermission(user, "finance.periods.manage")}
    />
  );
}
