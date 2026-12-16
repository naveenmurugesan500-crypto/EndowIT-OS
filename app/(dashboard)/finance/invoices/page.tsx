import { InvoicesClient } from "@/components/finance/InvoicesClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listStudentOptions } from "@/modules/academics/students/queries";
import {
  listCreditNotes,
  listInvoices,
  listUninvoicedEnrollments,
} from "@/modules/finance/invoices/queries";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function FinanceInvoicesPage({ searchParams }: PageProps) {
  const user = await requireAnyPermission([
    "finance.invoices.view",
    "finance.payments.view",
    "finance.reports.view",
    "finance:read",
  ]);

  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const branchId = typeof params.branchId === "string" ? params.branchId : undefined;
  const status = typeof params.status === "string" ? params.status : undefined;
  const q = typeof params.q === "string" ? params.q : undefined;
  const initialEnrollmentId =
    typeof params.enrollmentId === "string" ? params.enrollmentId : undefined;

  const canManage = hasPermission(user, "finance.invoices.manage");

  const [{ rows, totalCount }, creditNotes, uninvoicedEnrollments, students, branches] =
    await Promise.all([
      listInvoices({ branchId, status, search: q, page, pageSize: 20 }),
      listCreditNotes(branchId),
      canManage ? listUninvoicedEnrollments() : Promise.resolve([]),
      canManage ? listStudentOptions() : Promise.resolve([]),
      listAccessibleBranches(),
    ]);

  return (
    <InvoicesClient
      rows={rows}
      totalCount={totalCount}
      page={page}
      pageSize={20}
      creditNotes={creditNotes}
      uninvoicedEnrollments={uninvoicedEnrollments}
      students={students}
      branches={branches}
      canManage={canManage}
      canCollect={hasPermission(user, "finance.payments.collect")}
      canVoid={canManage && hasPermission(user, "finance.journals.reverse")}
      canEmail={hasAnyPermission(user, ["finance.invoices.email", "finance.invoices.manage"])}
      initialEnrollmentId={initialEnrollmentId}
    />
  );
}
