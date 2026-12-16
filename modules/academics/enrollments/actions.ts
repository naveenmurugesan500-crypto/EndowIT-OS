"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import { getEnrollmentHistory, type EnrollmentHistoryRow } from "./queries";
import {
  createEnrollmentSchema,
  updateEnrollmentStatusSchema,
  type CreateEnrollmentInput,
  type UpdateEnrollmentStatusInput,
} from "./schemas";

function revalidateEnrollmentPaths(studentId?: string, batchId?: string) {
  revalidatePath("/enrollments");
  revalidatePath("/students");
  revalidatePath("/batches");
  revalidatePath("/progress");
  revalidatePath("/academics");
  if (studentId) revalidatePath(`/students/${studentId}`);
  if (batchId) revalidatePath(`/batches/${batchId}`);
}

/**
 * Create a student course enrollment atomically using `create_enrollment_tx`.
 * Prevents duplicate active course enrollments, enforces batch capacity locks, and stores Finance snapshot fields.
 */
export async function createEnrollmentAction(
  input: CreateEnrollmentInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.enrollments.manage", "students:create"]);
    const parsed = createEnrollmentSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("create_enrollment_tx", {
      p_student_id: parsed.studentId,
      p_batch_id: parsed.batchId,
      p_total_fee_inr: parsed.totalFeeInr,
      p_discount_inr: parsed.discountInr,
      p_discount_reason: parsed.discountReason,
      p_invoice_reference: parsed.invoiceReference,
      p_payment_status: parsed.paymentStatus,
      p_notes: parsed.notes,
      p_enrolled_on: parsed.enrolledOn,
    });

    if (error || !data) {
      const message =
        error?.code === "23505"
          ? "Student already has an active enrollment in this course or batch."
          : error?.message ?? "Failed to create enrollment";
      throw new AppError(message, "ENROLLMENT_FAILED", error?.code === "23505" ? 409 : 400);
    }

    const row = data as { id: string; net_fee_inr?: number };

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "create_enrollment",
      entityType: "enrollment",
      entityId: row.id,
      newData: {
        student_id: parsed.studentId,
        batch_id: parsed.batchId,
        total_fee_inr: parsed.totalFeeInr,
        discount_inr: parsed.discountInr,
        payment_status: parsed.paymentStatus,
      },
    });

    revalidateEnrollmentPaths(parsed.studentId, parsed.batchId);
    return { ok: true, data: { id: row.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Update enrollment lifecycle status, payment status/invoice ref, or cancel with mandatory reason. */
export async function updateEnrollmentStatusAction(
  input: UpdateEnrollmentStatusInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "academics.enrollments.manage",
      "academics.batches.manage",
      "students:update",
    ]);
    const parsed = updateEnrollmentStatusSchema.parse(input);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("enrollments")
      .select("id, student_id, batch_id, status, payment_status, invoice_reference")
      .eq("id", parsed.enrollmentId)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Enrollment not found or branch access denied", "NOT_FOUND", 404);
    }

    const updatePayload: Record<string, unknown> = {
      status: parsed.status,
    };

    if (parsed.paymentStatus) {
      updatePayload.payment_status = parsed.paymentStatus;
    }
    if (parsed.invoiceReference !== undefined) {
      updatePayload.invoice_reference = parsed.invoiceReference;
    }
    if (parsed.status === "cancelled") {
      updatePayload.cancelled_at = new Date().toISOString();
      updatePayload.cancellation_reason = parsed.reason;
    }

    const { error } = await supabase
      .from("enrollments")
      .update(updatePayload)
      .eq("id", parsed.enrollmentId);

    if (error) {
      const message =
        error.code === "23505"
          ? "Cannot resume enrollment because student already has another active enrollment for this course."
          : error.message;
      throw new AppError(message, "UPDATE_FAILED", error.code === "23505" ? 409 : 400);
    }

    const actionMap: Record<string, string> = {
      active: "resumed",
      paused: "paused",
      completed: "completed",
      cancelled: "cancelled",
      dropped: "dropped",
    };

    const historyAction =
      existing.status !== parsed.status ? (actionMap[parsed.status] ?? "fee_updated") : "fee_updated";

    await supabase.from("enrollment_history").insert({
      enrollment_id: parsed.enrollmentId,
      student_id: existing.student_id,
      action: historyAction,
      old_data: {
        status: existing.status,
        payment_status: existing.payment_status,
        invoice_reference: existing.invoice_reference,
      },
      new_data: {
        status: parsed.status,
        payment_status: parsed.paymentStatus ?? existing.payment_status,
        invoice_reference: parsed.invoiceReference ?? existing.invoice_reference,
      },
      reason: parsed.reason,
      actor_id: actor.id,
    });

    await supabase.from("student_activities").insert({
      student_id: existing.student_id,
      actor_id: actor.id,
      activity_type: "status_change",
      summary:
        existing.status !== parsed.status
          ? `Enrollment changed from ${existing.status} to ${parsed.status}`
          : "Updated enrollment billing metadata",
      metadata: {
        enrollment_id: parsed.enrollmentId,
        reason: parsed.reason,
      },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "update_enrollment_status",
      entityType: "enrollment",
      entityId: parsed.enrollmentId,
      oldData: { status: existing.status, payment_status: existing.payment_status },
      newData: updatePayload,
    });

    revalidateEnrollmentPaths(existing.student_id, existing.batch_id);
    return { ok: true, data: { id: parsed.enrollmentId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Load audited history for one enrollment on demand in UI drawer/modal. */
export async function fetchEnrollmentHistoryAction(
  enrollmentId: string
): Promise<ActionResult<EnrollmentHistoryRow[]>> {
  try {
    await requireAnyPermission([
      "academics.enrollments.view",
      "academics.batches.view",
      "students:read",
    ]);
    const validId = uuidSchema.parse(enrollmentId);
    const history = await getEnrollmentHistory(validId);
    return { ok: true, data: history };
  } catch (error) {
    return toActionError(error);
  }
}
