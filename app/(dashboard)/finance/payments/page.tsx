import { PaymentsClient } from "@/components/finance/PaymentsClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listStudentOptions } from "@/modules/academics/students/queries";
import {
  listActiveBankCashAccounts,
  listOpenInvoicesForPayment,
  listPayments,
  listRefunds,
} from "@/modules/finance/payments/queries";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function FinancePaymentsPage({ searchParams }: PageProps) {
  const user = await requireAnyPermission([
    "finance.payments.view",
    "finance.reports.view",
    "finance:read",
  ]);

  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const branchId = typeof params.branchId === "string" ? params.branchId : undefined;
  const q = typeof params.q === "string" ? params.q : undefined;
  const initialStudentId = typeof params.studentId === "string" ? params.studentId : undefined;
  const initialInvoiceId = typeof params.invoiceId === "string" ? params.invoiceId : undefined;

  const canCollect = hasPermission(user, "finance.payments.collect");
  const canRefund = hasPermission(user, "finance.refunds.manage");

  const [{ rows, totalCount }, refunds, openInvoices, students, bankAccounts, branches] =
    await Promise.all([
      listPayments({ branchId, search: q, page, pageSize: 20 }),
      listRefunds(branchId),
      canCollect ? listOpenInvoicesForPayment() : Promise.resolve([]),
      canCollect ? listStudentOptions() : Promise.resolve([]),
      canCollect || canRefund ? listActiveBankCashAccounts(branchId) : Promise.resolve([]),
      listAccessibleBranches(),
    ]);

  return (
    <PaymentsClient
      rows={rows}
      totalCount={totalCount}
      page={page}
      pageSize={20}
      refunds={refunds}
      openInvoices={openInvoices}
      students={students}
      bankAccounts={bankAccounts}
      branches={branches}
      canCollect={canCollect}
      canRefund={canRefund}
      initialStudentId={initialStudentId}
      initialInvoiceId={initialInvoiceId}
    />
  );
}
