import { JournalsClient } from "@/components/finance/JournalsClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listPostableAccountOptions } from "@/modules/finance/accounts/queries";
import { listJournalEntries } from "@/modules/finance/journals/queries";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function FinanceJournalsPage({ searchParams }: PageProps) {
  const user = await requireAnyPermission([
    "finance.journals.view",
    "finance.reports.view",
  ]);

  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const branchId = typeof params.branchId === "string" ? params.branchId : undefined;
  const sourceType = typeof params.sourceType === "string" ? params.sourceType : undefined;
  const q = typeof params.q === "string" ? params.q : undefined;

  const [{ rows, totalCount }, branches, accounts] = await Promise.all([
    listJournalEntries({ branchId, sourceType, search: q, page, pageSize: 20 }),
    listAccessibleBranches(),
    listPostableAccountOptions(),
  ]);

  return (
    <JournalsClient
      rows={rows}
      totalCount={totalCount}
      page={page}
      pageSize={20}
      branches={branches}
      accounts={accounts}
      canPost={hasPermission(user, "finance.journals.post")}
      canReverse={hasPermission(user, "finance.journals.reverse")}
      canExport={hasPermission(user, "finance.reports.export")}
    />
  );
}
