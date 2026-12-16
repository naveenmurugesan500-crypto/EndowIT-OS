"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  createBatchSchema,
  transferBatchSchema,
  updateBatchSchema,
  type CreateBatchInput,
  type TransferBatchInput,
  type UpdateBatchInput,
} from "./schemas";

function revalidateBatchPaths(batchId?: string) {
  revalidatePath("/batches");
  if (batchId) {
    revalidatePath(`/batches/${batchId}`);
  }
  revalidatePath("/enrollments");
  revalidatePath("/timetable");
  revalidatePath("/attendance");
  revalidatePath("/assessments");
  revalidatePath("/academics");
}

/** Create a batch with auto-generated BCH-YYYY-XXXX code and branch scoping. */
export async function createBatchAction(
  input: CreateBatchInput
): Promise<ActionResult<{ id: string; code: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.batches.manage", "academics:batches_manage"]);
    const parsed = createBatchSchema.parse(input);
    const supabase = await createClient();

    const effectiveBranchId =
      parsed.branchId ?? (actor.canAccessAllBranches ? null : actor.branchId ?? null);

    const { data, error } = await supabase
      .from("batches")
      .insert({
        course_id: parsed.courseId,
        name: parsed.name,
        trainer_id: parsed.trainerId,
        branch_id: effectiveBranchId,
        start_date: parsed.startDate,
        end_date: parsed.endDate,
        schedule_summary: parsed.scheduleSummary,
        mode: parsed.mode,
        capacity: parsed.capacity,
        status: parsed.status,
        created_by: actor.id,
      })
      .select("id, code")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to create batch", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "create_batch",
      entityType: "batch",
      entityId: data.id,
      newData: {
        code: data.code,
        name: parsed.name,
        course_id: parsed.courseId,
        capacity: parsed.capacity,
      },
    });

    revalidateBatchPaths(data.id);
    return { ok: true, data: { id: data.id, code: data.code } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Update batch configuration; rejects lowering capacity below currently active seats. */
export async function updateBatchAction(
  input: UpdateBatchInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "academics.batches.manage",
      "academics:batches_manage",
      "academics:update_own_batch",
    ]);
    const parsed = updateBatchSchema.parse(input);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("batches")
      .select("id, code, name, capacity, status, branch_id")
      .eq("id", parsed.batchId)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Batch not found or branch access denied", "NOT_FOUND", 404);
    }

    const { count: activeCount } = await supabase
      .from("enrollments")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", parsed.batchId)
      .in("status", ["active", "paused"]);

    if ((activeCount ?? 0) > parsed.capacity) {
      throw new AppError(
        `Capacity cannot be reduced below currently enrolled seats (${activeCount}).`,
        "CAPACITY_CONFLICT",
        409
      );
    }

    const { error } = await supabase
      .from("batches")
      .update({
        course_id: parsed.courseId,
        name: parsed.name,
        trainer_id: parsed.trainerId,
        branch_id: parsed.branchId ?? existing.branch_id,
        start_date: parsed.startDate,
        end_date: parsed.endDate,
        schedule_summary: parsed.scheduleSummary,
        mode: parsed.mode,
        capacity: parsed.capacity,
        status: parsed.status,
      })
      .eq("id", parsed.batchId);

    if (error) {
      throw new AppError(error.message, "UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "update_batch",
      entityType: "batch",
      entityId: parsed.batchId,
      oldData: { capacity: existing.capacity, status: existing.status },
      newData: { name: parsed.name, capacity: parsed.capacity, status: parsed.status },
    });

    revalidateBatchPaths(parsed.batchId);
    return { ok: true, data: { id: parsed.batchId } };
  } catch (error) {
    return toActionError(error);
  }
}

/**
 * Execute an atomic, deadlock-free student batch transfer via `transfer_student_batch_tx`.
 * Locks both source & destination batches in ascending UUID order and validates seats + branch.
 */
export async function transferStudentBatchAction(
  input: TransferBatchInput
): Promise<ActionResult<{ enrollmentId: string; toBatchId: string }>> {
  try {
    const actor = await requireAnyPermission([
      "academics.batches.manage",
      "academics.enrollments.manage",
    ]);
    const parsed = transferBatchSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase.rpc("transfer_student_batch_tx", {
      p_enrollment_id: parsed.enrollmentId,
      p_to_batch_id: parsed.toBatchId,
      p_reason: parsed.reason,
    });

    if (error) {
      throw new AppError(error.message, "TRANSFER_FAILED", 409);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "transfer_student_batch",
      entityType: "enrollment",
      entityId: parsed.enrollmentId,
      newData: { to_batch_id: parsed.toBatchId, reason: parsed.reason },
    });

    revalidateBatchPaths(parsed.toBatchId);
    return {
      ok: true,
      data: { enrollmentId: parsed.enrollmentId, toBatchId: parsed.toBatchId },
    };
  } catch (error) {
    return toActionError(error);
  }
}
