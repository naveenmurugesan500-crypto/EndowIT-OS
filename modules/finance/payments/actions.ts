"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  recordPaymentSchema,
  refundPaymentSchema,
} from "@/modules/finance/validations";

export async function recordPaymentAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; receiptNumber: string }>> {
  try {
    const actor = await requirePermission("finance.payments.collect");
    const parsed = recordPaymentSchema.parse(rawInput);

    const allocTotal = parsed.allocations.reduce((s, a) => s + a.allocated_inr, 0);
    if (allocTotal > parsed.amountInr + 0.001) {
      throw new Error("Sum of invoice allocations cannot exceed the receipt amount");
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("record_payment_tx", {
      p_student_id: parsed.studentId,
      p_bank_account_id: parsed.bankAccountId,
      p_amount_inr: parsed.amountInr,
      p_method: parsed.method,
      p_payment_date: parsed.paymentDate ?? null,
      p_reference_no: parsed.referenceNo,
      p_allocations: parsed.allocations,
      p_notes: parsed.notes,
      p_idempotency_key: parsed.idempotencyKey ?? null,
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to record fee payment");
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.payment.record",
      entityType: "payments",
      entityId: data.id,
      newData: {
        receiptNumber: data.receipt_number,
        studentId: parsed.studentId,
        amountInr: data.amount_inr,
        allocatedInr: data.allocated_inr,
        method: parsed.method,
      },
    });

    revalidatePath("/finance/payments");
    revalidatePath("/finance/receivables");
    revalidatePath("/finance/invoices");
    revalidatePath("/finance/banking");
    revalidatePath("/finance/journals");
    revalidatePath("/finance");
    revalidatePath("/enrollments");

    return { ok: true, data: { id: data.id, receiptNumber: data.receipt_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function refundPaymentAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; refundNumber: string }>> {
  try {
    const actor = await requirePermission("finance.refunds.manage");
    const parsed = refundPaymentSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("refund_student_payment_tx", {
      p_payment_id: parsed.paymentId,
      p_bank_account_id: parsed.bankAccountId,
      p_amount_inr: parsed.amountInr,
      p_method: parsed.method,
      p_reason: parsed.reason,
      p_refund_date: parsed.refundDate ?? null,
      p_reference_no: parsed.referenceNo,
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to issue student refund");
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.payment.refund",
      entityType: "student_refunds",
      entityId: data.id,
      newData: {
        refundNumber: data.refund_number,
        paymentId: parsed.paymentId,
        amountInr: data.amount_inr,
        reason: parsed.reason,
      },
    });

    revalidatePath("/finance/payments");
    revalidatePath("/finance/receivables");
    revalidatePath("/finance/invoices");
    revalidatePath("/finance/banking");
    revalidatePath("/finance/journals");
    revalidatePath("/finance");
    revalidatePath("/enrollments");

    return { ok: true, data: { id: data.id, refundNumber: data.refund_number } };
  } catch (error) {
    return toActionError(error);
  }
}
