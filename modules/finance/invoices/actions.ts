"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  createStandaloneInvoiceSchema,
  generateEnrollmentInvoiceSchema,
  issueCreditNoteSchema,
  voidInvoiceSchema,
} from "@/modules/finance/validations";
import { getInvoiceDetail } from "@/modules/finance/invoices/queries";
import { generateInvoicePDF } from "@/modules/finance/invoices/pdf";
import { getOrganizationSettings, sendDocumentEmailWithLog } from "@/modules/notifications/email";

const serviceInvoiceItemSchema = z.object({
  description: z.string().trim().min(2, "Item description required").max(180),
  sacCode: z.string().trim().min(4).max(12).default("999293"),
  quantity: z.coerce.number().int().min(1).max(100),
  unitPriceInr: z.coerce.number().positive().max(10000000),
  discountInr: z.coerce.number().min(0).max(10000000).default(0),
  taxRatePct: z.coerce.number().min(0).max(28).default(18),
});

const createServiceInvoiceSchema = z.object({
  studentId: z.string().uuid(),
  invoiceType: z.enum(["tuition", "admission", "certification", "service", "misc"]),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  taxMode: z.enum(["inclusive", "exclusive", "exempt"]),
  gstType: z.enum(["intra_state", "inter_state", "exempt"]),
  placeOfSupply: z.string().trim().max(80).optional().or(z.literal("")),
  studentGstin: z.string().trim().max(15).optional().or(z.literal("")),
  paymentTerms: z.string().trim().max(400).optional().or(z.literal("")),
  notes: z.string().trim().max(400).optional().or(z.literal("")),
  idempotencyKey: z.string().trim().max(120).optional().or(z.literal("")),
  items: z.array(serviceInvoiceItemSchema).min(1, "Add at least one billable item"),
});

const sendInvoiceEmailSchema = z.object({
  invoiceId: z.string().uuid(),
});

export async function generateEnrollmentInvoiceAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; invoiceNumber: string }>> {
  try {
    const actor = await requirePermission("finance.invoices.manage");
    const parsed = generateEnrollmentInvoiceSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("generate_enrollment_invoice_tx", {
      p_enrollment_id: parsed.enrollmentId,
      p_issue_date: parsed.issueDate ?? null,
      p_due_date: parsed.dueDate ?? null,
      p_tax_mode: parsed.taxMode,
      p_gst_type: parsed.gstType,
      p_tax_rate_pct: parsed.taxRatePct,
      p_sac_code: parsed.sacCode,
      p_place_of_supply: parsed.placeOfSupply,
      p_student_gstin: parsed.studentGstin,
      p_notes: parsed.notes,
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to generate tuition invoice");
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.invoice.generate_enrollment",
      entityType: "invoices",
      entityId: data.id,
      newData: {
        invoiceNumber: data.invoice_number,
        enrollmentId: parsed.enrollmentId,
        totalInr: data.total_inr,
      },
    });

    revalidatePath("/finance/invoices");
    revalidatePath("/finance/receivables");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/gst");
    revalidatePath("/finance");
    revalidatePath("/enrollments");

    return { ok: true, data: { id: data.id, invoiceNumber: data.invoice_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function createStandaloneInvoiceAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; invoiceNumber: string }>> {
  try {
    const actor = await requirePermission("finance.invoices.manage");
    const parsed = createStandaloneInvoiceSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("create_standalone_invoice_tx", {
      p_student_id: parsed.studentId,
      p_description: parsed.description,
      p_amount_inr: parsed.amountInr,
      p_issue_date: parsed.issueDate ?? null,
      p_due_date: parsed.dueDate ?? null,
      p_tax_mode: parsed.taxMode,
      p_gst_type: parsed.gstType,
      p_tax_rate_pct: parsed.taxRatePct,
      p_sac_code: parsed.sacCode,
      p_notes: parsed.notes,
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to create standalone fee invoice");
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.invoice.create_standalone",
      entityType: "invoices",
      entityId: data.id,
      newData: {
        invoiceNumber: data.invoice_number,
        studentId: parsed.studentId,
        totalInr: data.total_inr,
      },
    });

    revalidatePath("/finance/invoices");
    revalidatePath("/finance/receivables");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/gst");
    revalidatePath("/finance");

    return { ok: true, data: { id: data.id, invoiceNumber: data.invoice_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function issueCreditNoteAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; creditNoteNumber: string }>> {
  try {
    const actor = await requirePermission("finance.invoices.manage");
    const parsed = issueCreditNoteSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("issue_credit_note_tx", {
      p_invoice_id: parsed.invoiceId,
      p_amount_inr: parsed.amountInr,
      p_reason: parsed.reason,
      p_issue_date: parsed.issueDate ?? null,
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to issue credit note");
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.credit_note.issue",
      entityType: "credit_notes",
      entityId: data.id,
      newData: {
        creditNoteNumber: data.credit_note_number,
        invoiceId: parsed.invoiceId,
        amountInr: data.total_inr,
        reason: parsed.reason,
      },
    });

    revalidatePath("/finance/invoices");
    revalidatePath("/finance/receivables");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/gst");
    revalidatePath("/finance");
    revalidatePath("/enrollments");

    return { ok: true, data: { id: data.id, creditNoteNumber: data.credit_note_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function voidInvoiceAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; invoiceNumber: string }>> {
  try {
    const actor = await requirePermission("finance.invoices.manage");
    const parsed = voidInvoiceSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("void_invoice_tx", {
      p_invoice_id: parsed.invoiceId,
      p_reason: parsed.reason,
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to void invoice");
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.invoice.void",
      entityType: "invoices",
      entityId: data.id,
      newData: {
        invoiceNumber: data.invoice_number,
        reason: parsed.reason,
      },
    });

    revalidatePath("/finance/invoices");
    revalidatePath("/finance/receivables");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/gst");
    revalidatePath("/finance");
    revalidatePath("/enrollments");

    return { ok: true, data: { id: data.id, invoiceNumber: data.invoice_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function createServiceInvoiceAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; invoiceNumber: string }>> {
  try {
    const actor = await requirePermission("finance.invoices.manage");
    const parsed = createServiceInvoiceSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("create_service_invoice_tx", {
      p_student_id: parsed.studentId,
      p_invoice_type: parsed.invoiceType,
      p_issue_date: parsed.issueDate,
      p_due_date: parsed.dueDate,
      p_tax_mode: parsed.taxMode,
      p_gst_type: parsed.gstType,
      p_place_of_supply_state: parsed.placeOfSupply || null,
      p_student_gstin: parsed.studentGstin || null,
      p_payment_terms: parsed.paymentTerms || null,
      p_notes: parsed.notes || null,
      p_items: parsed.items,
      p_idempotency_key: parsed.idempotencyKey || null,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to create service invoice", "INVOICE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.invoice.create_service",
      entityType: "invoices",
      entityId: data.id,
      newData: {
        invoiceNumber: data.invoice_number,
        invoiceType: parsed.invoiceType,
        itemCount: parsed.items.length,
        totalInr: data.total_inr,
      },
    });

    revalidatePath("/finance/invoices");
    revalidatePath("/finance/receivables");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/gst");
    revalidatePath("/finance");

    return { ok: true, data: { id: data.id, invoiceNumber: data.invoice_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function sendInvoiceEmailAction(
  rawInput: unknown
): Promise<ActionResult<{ status: string; message: string }>> {
  try {
    const actor = await requireAnyPermission([
      "finance.invoices.email",
      "finance.invoices.manage",
    ]);
    const parsed = sendInvoiceEmailSchema.parse(rawInput);
    const detail = await getInvoiceDetail(parsed.invoiceId);
    if (!detail) {
      throw new AppError("Invoice not found or branch access denied", "NOT_FOUND", 404);
    }
    if (detail.invoice.status === "void" || detail.invoice.status === "draft") {
      throw new AppError("Cannot email a draft or voided invoice", "INVALID_STATUS", 400);
    }

    const org = await getOrganizationSettings();
    const pdfBytes = await generateInvoicePDF(detail.invoice, org);
    const recipientEmail = detail.invoice.customer_email ?? null;

    const res = await sendDocumentEmailWithLog({
      documentType: "invoice",
      documentId: detail.invoice.id,
      documentNumber: detail.invoice.invoice_number,
      branchId: detail.invoice.branch_id,
      recipientEmail,
      recipientName: detail.invoice.customer_name ?? detail.invoice.student_name,
      subject: `Tax Invoice ${detail.invoice.invoice_number} — ${org.company_short_name}`,
      htmlBody: `<p>Dear ${detail.invoice.customer_name ?? detail.invoice.student_name},</p><p>Please find attached Tax Invoice <strong>${detail.invoice.invoice_number}</strong> for ₹${detail.invoice.total_inr.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (Balance Due: ₹${detail.invoice.balance_inr.toLocaleString("en-IN", { minimumFractionDigits: 2 })}).</p><p>Regards,<br/>${org.company_short_name} Accounts</p>`,
      textBody: `Dear ${detail.invoice.customer_name ?? detail.invoice.student_name},\n\nPlease find attached Tax Invoice ${detail.invoice.invoice_number} for ₹${detail.invoice.total_inr.toLocaleString("en-IN", { minimumFractionDigits: 2 })} (Balance Due: ₹${detail.invoice.balance_inr.toLocaleString("en-IN", { minimumFractionDigits: 2 })}).\n\nRegards,\n${org.company_short_name} Accounts`,
      attachmentFilename: `Invoice-${detail.invoice.invoice_number}.pdf`,
      attachmentPdf: pdfBytes,
      idempotencyKey: `invoice:${detail.invoice.id}`,
      triggeredBy: actor.id,
    });

    if (res.status === "sent") {
      const supabase = await createClient();
      await supabase
        .from("invoices")
        .update({ last_emailed_at: new Date().toISOString() })
        .eq("id", detail.invoice.id);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.invoice.email",
      entityType: "invoices",
      entityId: detail.invoice.id,
      newData: {
        invoiceNumber: detail.invoice.invoice_number,
        status: res.status,
      },
    });

    revalidatePath("/finance/invoices");
    revalidatePath(`/finance/invoices/${detail.invoice.id}`);
    revalidatePath("/settings/notifications");

    const msgMap: Record<string, string> = {
      sent: `Invoice ${detail.invoice.invoice_number} sent to ${recipientEmail}.`,
      already_sent: `Invoice was already delivered to ${recipientEmail} (duplicate prevented).`,
      disconnected:
        "Email provider is disconnected. Logged cleanly; configure Resend or Webhook Relay in Settings -> Notifications.",
      skipped_no_email: "Student/customer email address is missing on profile.",
      failed: res.error ?? "Failed to send invoice email.",
    };

    return {
      ok: true,
      data: { status: res.status, message: msgMap[res.status] ?? "Processed" },
    };
  } catch (error) {
    return toActionError(error);
  }
}
