import { notFound } from "next/navigation";
import { InvoiceDetailClient } from "@/components/finance/InvoiceDetailClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { getInvoiceDetail } from "@/modules/finance/invoices/queries";
import { getOrganizationSettings } from "@/modules/notifications/email";

export const dynamic = "force-dynamic";

export default async function FinanceInvoiceDetailPage(context: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAnyPermission([
    "finance.invoices.view",
    "finance.payments.view",
    "finance.reports.view",
    "finance:read",
  ]);
  const { id } = await context.params;
  const [detail, org] = await Promise.all([getInvoiceDetail(id), getOrganizationSettings()]);
  if (!detail) {
    notFound();
  }

  return (
    <InvoiceDetailClient
      detail={detail}
      org={org}
      canCollect={hasPermission(user, "finance.payments.collect")}
      canEmail={hasAnyPermission(user, ["finance.invoices.email", "finance.invoices.manage"])}
    />
  );
}
