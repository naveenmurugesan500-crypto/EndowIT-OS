import { ReceivablesClient } from "@/components/finance/ReceivablesClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listAccountsReceivableAging } from "@/modules/finance/payments/queries";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function FinanceReceivablesPage({ searchParams }: PageProps) {
  const user = await requireAnyPermission([
    "finance.payments.view",
    "finance.reports.view",
    "finance:read",
  ]);

  const params = await searchParams;
  const branchId = typeof params.branchId === "string" ? params.branchId : undefined;
  const bucket = typeof params.bucket === "string" ? params.bucket : undefined;
  const q = typeof params.q === "string" ? params.q : undefined;

  const [{ rows, buckets }, branches] = await Promise.all([
    listAccountsReceivableAging({ branchId, bucket, search: q }),
    listAccessibleBranches(),
  ]);

  return (
    <ReceivablesClient
      rows={rows}
      buckets={buckets}
      branches={branches}
      canCollect={hasPermission(user, "finance.payments.collect")}
      canExport={hasPermission(user, "finance.reports.export")}
    />
  );
}
