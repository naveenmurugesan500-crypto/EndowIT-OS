import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { writeAuditLog } from "@/lib/auth/audit";
import { getInvoiceDetail } from "@/modules/finance/invoices/queries";
import { generateInvoicePDF } from "@/modules/finance/invoices/pdf";
import { getOrganizationSettings } from "@/modules/notifications/email";

export async function GET(
  _req: Request,
  context: { params: Promise<{ invoiceId: string }> }
) {
  const actor = await getCurrentUser();
  if (!actor || !actor.isActive) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (
    !hasAnyPermission(actor, [
      "finance.invoices.view",
      "finance.payments.view",
      "finance.reports.view",
      "finance:read",
    ])
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { invoiceId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) {
    return NextResponse.json({ error: "Invalid invoice ID" }, { status: 400 });
  }

  const [detail, org] = await Promise.all([
    getInvoiceDetail(invoiceId),
    getOrganizationSettings(),
  ]);

  if (!detail) {
    return NextResponse.json({ error: "Invoice not found or branch access denied" }, { status: 404 });
  }

  const pdfBytes = await generateInvoicePDF(detail.invoice, org);

  await writeAuditLog({
    actorId: actor.id,
    module: "finance",
    action: "finance.invoice.pdf_download",
    entityType: "invoices",
    entityId: detail.invoice.id,
    newData: {
      invoiceNumber: detail.invoice.invoice_number,
      totalInr: detail.invoice.total_inr,
    },
  });

  const safeFilename = detail.invoice.invoice_number.replace(/[^A-Za-z0-9_.-]/g, "_");
  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Invoice-${safeFilename}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
