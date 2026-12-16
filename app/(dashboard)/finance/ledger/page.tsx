import { GeneralLedgerClient } from "@/components/finance/GeneralLedgerClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listPostableAccountOptions } from "@/modules/finance/accounts/queries";
import { listGeneralLedger } from "@/modules/finance/journals/queries";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function FinanceGeneralLedgerPage({ searchParams }: PageProps) {
  const user = await requireAnyPermission([
    "finance.journals.view",
    "finance.reports.view",
  ]);

  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const branchId = typeof params.branchId === "string" ? params.branchId : undefined;
  const accountId = typeof params.accountId === "string" ? params.accountId : undefined;
  const dateFrom = typeof params.dateFrom === "string" ? params.dateFrom : undefined;
  const dateTo = typeof params.dateTo === "string" ? params.dateTo : undefined;
  const q = typeof params.q === "string" ? params.q : undefined;

  const [ledger, branches, accounts] = await Promise.all([
    listGeneralLedger({ branchId, accountId, dateFrom, dateTo, search: q, page, pageSize: 25 }),
    listAccessibleBranches(),
    listPostableAccountOptions(),
  ]);

  return (
    <GeneralLedgerClient
      rows={ledger.rows}
      totalCount={ledger.totalCount}
      totalDebitInr={ledger.totalDebitInr}
      totalCreditInr={ledger.totalCreditInr}
      page={page}
      pageSize={25}
      branches={branches}
      accounts={accounts}
      canExport={hasPermission(user, "finance.reports.export")}
    />
  );
}
