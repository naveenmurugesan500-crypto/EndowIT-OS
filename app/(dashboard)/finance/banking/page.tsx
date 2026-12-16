import { BankingClient } from "@/components/finance/BankingClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listPostableAccountOptions } from "@/modules/finance/accounts/queries";
import {
  listBankAccountsDetailed,
  listBankTransactions,
} from "@/modules/finance/banking/queries";

export default async function FinanceBankingPage() {
  const user = await requireAnyPermission([
    "finance.banking.view",
    "finance.reports.view",
    "finance:read",
  ]);

  const canManage = hasPermission(user, "finance.banking.manage");
  const canReconcile = hasAnyPermission(user, ["finance.banking.reconcile", "finance.banking.manage"]);

  const [accounts, transactions, branches, assetGlAccounts] = await Promise.all([
    listBankAccountsDetailed(),
    listBankTransactions(),
    listAccessibleBranches(),
    canManage ? listPostableAccountOptions({ accountTypes: ["asset"] }) : Promise.resolve([]),
  ]);

  return (
    <BankingClient
      accounts={accounts}
      transactions={transactions}
      branches={branches}
      assetGlAccounts={assetGlAccounts}
      canManage={canManage}
      canReconcile={canReconcile}
    />
  );
}
