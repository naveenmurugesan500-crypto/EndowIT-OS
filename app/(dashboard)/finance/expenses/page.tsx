import { ExpensesClient } from "@/components/finance/ExpensesClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listPostableAccountOptions } from "@/modules/finance/accounts/queries";
import { listExpenses, listVendors } from "@/modules/finance/payables/queries";
import { listActiveBankCashAccounts } from "@/modules/finance/payments/queries";

export default async function FinanceExpensesPage() {
  const user = await requireAnyPermission([
    "finance.expenses.view",
    "finance.reports.view",
    "finance:read",
  ]);

  const canManage = hasPermission(user, "finance.expenses.manage");
  const canApprove = hasAnyPermission(user, ["finance.expenses.approve", "finance:approve"]);

  const [rows, branches, vendors, expenseAccounts, bankAccounts] = await Promise.all([
    listExpenses(),
    listAccessibleBranches(),
    listVendors(undefined, true),
    canApprove ? listPostableAccountOptions({ accountTypes: ["expense"] }) : Promise.resolve([]),
    canApprove ? listActiveBankCashAccounts() : Promise.resolve([]),
  ]);

  return (
    <ExpensesClient
      rows={rows}
      branches={branches}
      vendors={vendors}
      expenseAccounts={expenseAccounts}
      bankAccounts={bankAccounts}
      canManage={canManage}
      canApprove={canApprove}
    />
  );
}
