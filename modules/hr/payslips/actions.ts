"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission, requireAuth } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { writeAuditLog } from "@/lib/auth/audit";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { generatePayslipPDF, type PayslipPdfInput } from "@/modules/hr/payslips/pdf";
import { sendInvoiceEmailAction } from "@/modules/finance/invoices/actions";
import { getOrganizationSettings, sendDocumentEmailWithLog } from "@/modules/notifications/email";

const sendPayslipSchema = z.object({
  runId: z.string().uuid(),
});

const retryEmailSchema = z.object({
  logId: z.string().uuid(),
});

async function loadFinalizedPayslipForDelivery(runId: string): Promise<{
  payslip: PayslipPdfInput;
  branchId: string | null;
  recipientEmail: string | null;
}> {
  const supabase = await createClient();
  const { data: run, error } = await supabase
    .from("payroll_runs")
    .select("*")
    .eq("id", runId)
    .single();

  if (error || !run) {
    throw new AppError("Payslip not found or access denied", "NOT_FOUND", 404);
  }
  if (run.status !== "approved" && run.status !== "paid") {
    throw new AppError(
      "Payslip PDF and email are only permitted after payroll is finalized (approved/paid).",
      "PAYSLIP_NOT_FINALIZED",
      400
    );
  }

  const [{ data: emp }, { data: batch }, { data: branch }] = await Promise.all([
    supabase
      .from("employees")
      .select(
        "employee_code, full_name, department, designation, personal_email, email, pan_masked, bank_name, bank_account_last4, ifsc_code, uan_number"
      )
      .eq("id", run.employee_id)
      .single(),
    run.payroll_batch_id
      ? supabase.from("payroll_batches").select("batch_number").eq("id", run.payroll_batch_id).maybeSingle()
      : Promise.resolve({ data: null }),
    run.branch_id
      ? supabase.from("branches").select("name").eq("id", run.branch_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (!emp) {
    throw new AppError("Employee profile missing for payslip", "NOT_FOUND", 404);
  }

  return {
    payslip: {
      id: run.id,
      payslip_number: run.payslip_number ?? `SLIP-${run.month_year}`,
      batch_number: batch?.batch_number ?? null,
      month_year: run.month_year,
      status: run.status,
      paid_on: run.paid_on,
      payment_reference: run.payment_reference,
      employee_code: emp.employee_code,
      employee_name: emp.full_name ?? emp.employee_code,
      department: emp.department,
      designation: emp.designation,
      branch_name: branch?.name ?? null,
      pan_masked: emp.pan_masked,
      bank_name: emp.bank_name,
      bank_account_last4: emp.bank_account_last4,
      ifsc_code: emp.ifsc_code,
      uan_number: emp.uan_number,
      working_days: Number(run.working_days ?? 30),
      paid_days: Number(run.paid_days ?? 30),
      lop_days: Number(run.lop_days ?? 0),
      basic_inr: Number(run.basic_inr),
      hra_inr: Number(run.hra_inr ?? 0),
      other_allowances_inr: Number(run.other_allowances_inr ?? 0),
      incentives_inr: Number(run.incentives_inr ?? 0),
      overtime_pay_inr: Number(run.overtime_pay_inr ?? 0),
      reimbursements_inr: Number(run.reimbursements_inr ?? 0),
      allowances_inr: Number(run.allowances_inr),
      lop_deduction_inr: Number(run.lop_deduction_inr ?? 0),
      pf_deduction_inr: Number(run.pf_deduction_inr ?? 0),
      pt_deduction_inr: Number(run.pt_deduction_inr ?? 0),
      tds_deduction_inr: Number(run.tds_deduction_inr ?? 0),
      advance_deduction_inr: Number(run.advance_deduction_inr ?? 0),
      other_deductions_inr: Number(run.other_deductions_inr ?? 0),
      deductions_inr: Number(run.deductions_inr),
      net_pay_inr: Number(run.net_pay_inr),
    },
    branchId: run.branch_id ?? null,
    // Strictly prefer registered personal email for payslips as requested
    recipientEmail: emp.personal_email ?? emp.email ?? null,
  };
}

/**
 * Trigger automatic idempotent payslip PDF emails for every finalized run in a payroll batch.
 * Never fails the payroll transaction if email delivery is disconnected or incomplete;
 * instead logs exact delivery outcomes (`sent` / `disconnected` / `failed` / `skipped_no_email`).
 */
export async function dispatchBatchPayslipEmails(
  batchId: string,
  actorId: string
): Promise<{ sent: number; disconnected: number; failed: number; skipped: number }> {
  const supabase = await createClient();
  const { data: runs } = await supabase
    .from("payroll_runs")
    .select("id, status")
    .eq("payroll_batch_id", batchId)
    .in("status", ["approved", "paid"]);

  const org = await getOrganizationSettings();
  const counts = { sent: 0, disconnected: 0, failed: 0, skipped: 0 };

  for (const r of runs ?? []) {
    try {
      const { payslip, branchId, recipientEmail } = await loadFinalizedPayslipForDelivery(r.id);
      const pdfBytes = await generatePayslipPDF(payslip, org);
      const res = await sendDocumentEmailWithLog({
        documentType: "payslip",
        documentId: payslip.id,
        documentNumber: payslip.payslip_number,
        branchId,
        recipientEmail,
        recipientName: payslip.employee_name,
        subject: `Payslip ${payslip.payslip_number} for ${payslip.month_year} — ${org.company_short_name}`,
        htmlBody: `<p>Dear ${payslip.employee_name},</p><p>Please find attached your finalized salary payslip <strong>${payslip.payslip_number}</strong> for <strong>${payslip.month_year}</strong>.</p><p>Regards,<br/>${org.company_short_name} HR &amp; Payroll</p>`,
        textBody: `Dear ${payslip.employee_name},\n\nPlease find attached your finalized salary payslip ${payslip.payslip_number} for ${payslip.month_year}.\n\nRegards,\n${org.company_short_name} HR & Payroll`,
        attachmentFilename: `Payslip-${payslip.payslip_number}.pdf`,
        attachmentPdf: pdfBytes,
        idempotencyKey: `payslip:${payslip.id}`,
        triggeredBy: actorId,
      });

      if (res.status === "sent" || res.status === "already_sent") counts.sent += 1;
      else if (res.status === "disconnected") counts.disconnected += 1;
      else if (res.status === "skipped_no_email") counts.skipped += 1;
      else counts.failed += 1;
    } catch {
      counts.failed += 1;
    }
  }

  return counts;
}

/** Manually send or retry emailing a finalized payslip PDF to the employee's personal email. */
export async function sendPayslipEmailAction(
  input: z.input<typeof sendPayslipSchema>
): Promise<ActionResult<{ status: string; message: string }>> {
  try {
    const actor = await requireAnyPermission([
      "hr.payroll.approve",
      "hr.payroll.manage",
      "hr:payroll_manage",
    ]);
    const parsed = sendPayslipSchema.parse(input);
    const org = await getOrganizationSettings();
    const { payslip, branchId, recipientEmail } = await loadFinalizedPayslipForDelivery(
      parsed.runId
    );

    const pdfBytes = await generatePayslipPDF(payslip, org);
    const res = await sendDocumentEmailWithLog({
      documentType: "payslip",
      documentId: payslip.id,
      documentNumber: payslip.payslip_number,
      branchId,
      recipientEmail,
      recipientName: payslip.employee_name,
      subject: `Payslip ${payslip.payslip_number} for ${payslip.month_year} — ${org.company_short_name}`,
      htmlBody: `<p>Dear ${payslip.employee_name},</p><p>Please find attached your salary payslip <strong>${payslip.payslip_number}</strong> for <strong>${payslip.month_year}</strong>.</p><p>Regards,<br/>${org.company_short_name} HR &amp; Payroll</p>`,
      textBody: `Dear ${payslip.employee_name},\n\nAttached is your finalized payslip ${payslip.payslip_number} for ${payslip.month_year}.\n\nRegards,\n${org.company_short_name} HR & Payroll`,
      attachmentFilename: `Payslip-${payslip.payslip_number}.pdf`,
      attachmentPdf: pdfBytes,
      idempotencyKey: `payslip:${payslip.id}`,
      triggeredBy: actor.id,
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "send_payslip_email",
      entityType: "payroll_run",
      entityId: payslip.id,
      newData: {
        payslip_number: payslip.payslip_number,
        status: res.status,
      },
    });

    revalidatePath("/hr/payslips");
    revalidatePath("/hr/payroll");
    revalidatePath("/settings/notifications");

    const msgMap: Record<string, string> = {
      sent: `Payslip sent to ${recipientEmail}.`,
      already_sent: `Payslip was already sent to ${recipientEmail} (duplicate prevented).`,
      disconnected:
        "Email provider is disconnected. Delivery attempt logged cleanly; configure Resend/Relay in Settings -> Notifications to retry.",
      skipped_no_email:
        "Employee does not have a valid personal/work email registered yet.",
      failed: res.error ?? "Email dispatch failed.",
    };

    return {
      ok: true,
      data: { status: res.status, message: msgMap[res.status] ?? "Processed" },
    };
  } catch (error) {
    return toActionError(error);
  }
}

/** Retry any non-sent document email delivery log entry cleanly (Payslip or Invoice). */
export async function retryDocumentEmailAction(
  input: z.input<typeof retryEmailSchema>
): Promise<ActionResult<{ status: string; message: string }>> {
  try {
    const actor = await requireAuth();
    const parsed = retryEmailSchema.parse(input);
    const supabase = await createClient();

    const { data: log, error } = await supabase
      .from("document_email_logs")
      .select("id, document_type, document_id, status")
      .eq("id", parsed.logId)
      .single();

    if (error || !log) {
      throw new AppError("Email delivery log not found or access denied", "NOT_FOUND", 404);
    }
    if (log.status === "sent") {
      return {
        ok: true,
        data: { status: "already_sent", message: "Document was already delivered." },
      };
    }

    if (log.document_type === "payslip") {
      if (
        !hasPermission(actor, "hr.payroll.approve") &&
        !hasPermission(actor, "hr.payroll.manage") &&
        !hasPermission(actor, "settings.notifications.manage")
      ) {
        throw new AppError("Insufficient permissions to retry payslip delivery", "FORBIDDEN", 403);
      }
      return await sendPayslipEmailAction({ runId: log.document_id });
    }

    if (log.document_type === "invoice") {
      if (
        !hasPermission(actor, "finance.invoices.email") &&
        !hasPermission(actor, "finance.invoices.manage") &&
        !hasPermission(actor, "settings.notifications.manage")
      ) {
        throw new AppError("Insufficient permissions to retry invoice email", "FORBIDDEN", 403);
      }
      return await sendInvoiceEmailAction({ invoiceId: log.document_id });
    }

    throw new AppError("Unsupported document type", "UNSUPPORTED", 400);
  } catch (error) {
    return toActionError(error);
  }
}
