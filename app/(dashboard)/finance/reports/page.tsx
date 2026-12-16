import { ReportsClient } from "@/components/finance/ReportsClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { getFinancialStatements } from "@/modules/finance/reports/queries";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function FinanceReportsPage({ searchParams }: PageProps) {
  const user = await requireAnyPermission([
    "finance.reports.view",
    "finance.journals.view",
  ]);

  const params = await searchParams;
  const branchId = typeof params.branchId === "string" ? params.branchId : undefined;
  const dateFrom = typeof params.dateFrom === "string" ? params.dateFrom : undefined;
  const dateTo = typeof params.dateTo === "string" ? params.dateTo : undefined;

  const [statements, branches] = await Promise.all([
    getFinancialStatements({ branchId, dateFrom, dateTo }),
    listAccessibleBranches(),
  ]);

  return (
    <ReportsClient
      statements={statements}
      branches={branches}
      canExport={hasPermission(user, "finance.reports.export")}
    />
  );
}
