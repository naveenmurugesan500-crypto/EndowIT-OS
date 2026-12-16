import { PayablesClient } from "@/components/finance/PayablesClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listPostableAccountOptions } from "@/modules/finance/accounts/queries";
import {
  listVendorBills,
  listVendorPayments,
  listVendors,
} from "@/modules/finance/payables/queries";
import { listActiveBankCashAccounts } from "@/modules/finance/payments/queries";

export default async function FinancePayablesPage() {
  const user = await requireAnyPermission([
    "finance.payables.view",
    "finance.reports.view",
  ]);

  const canManage = hasPermission(user, "finance.payables.manage");

  const [vendors, bills, vendorPayments, branches, expenseAccounts, bankAccounts] =
    await Promise.all([
      listVendors(),
      listVendorBills(),
      listVendorPayments(),
      listAccessibleBranches(),
      canManage ? listPostableAccountOptions({ accountTypes: ["expense"] }) : Promise.resolve([]),
      canManage ? listActiveBankCashAccounts() : Promise.resolve([]),
    ]);

  return (
    <PayablesClient
      vendors={vendors}
      bills={bills}
      vendorPayments={vendorPayments}
      branches={branches}
      expenseAccounts={expenseAccounts}
      bankAccounts={bankAccounts}
      canManage={canManage}
    />
  );
}
