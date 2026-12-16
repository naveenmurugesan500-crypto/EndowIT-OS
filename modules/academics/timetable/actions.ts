"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import {
  rescheduleTimetableSlotSchema,
  upsertTimetableSlotSchema,
  type RescheduleTimetableSlotInput,
  type UpsertTimetableSlotInput,
} from "./schemas";

/** Create or update a recurring weekly timetable slot (database trigger enforces conflict prevention). */
export async function upsertTimetableSlotAction(
  input: UpsertTimetableSlotInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("academics.timetable.manage");
    const parsed = upsertTimetableSlotSchema.parse(input);
    const supabase = await createClient();

    if (parsed.slotId) {
      const { error } = await supabase
        .from("timetable_slots")
        .update({
          batch_id: parsed.batchId,
          trainer_id: parsed.trainerId,
          day_of_week: parsed.dayOfWeek,
          start_time: parsed.startTime,
          end_time: parsed.endTime,
          delivery_mode: parsed.deliveryMode,
          location_or_link: parsed.locationOrLink,
          effective_from: parsed.effectiveFrom,
          effective_to: parsed.effectiveTo,
          is_active: parsed.isActive,
        })
        .eq("id", parsed.slotId);

      if (error) {
        const isConflict = error.message.toLowerCase().includes("conflict");
        throw new AppError(error.message, isConflict ? "SCHEDULE_CONFLICT" : "UPDATE_FAILED", isConflict ? 409 : 400);
      }

      await writeAuditLog({
        actorId: actor.id,
        module: "academics",
        action: "update_timetable_slot",
        entityType: "timetable_slot",
        entityId: parsed.slotId,
        newData: { batch_id: parsed.batchId, trainer_id: parsed.trainerId, day_of_week: parsed.dayOfWeek },
      });

      revalidatePath("/timetable");
      return { ok: true, data: { id: parsed.slotId } };
    }

    const { data, error } = await supabase
      .from("timetable_slots")
      .insert({
        batch_id: parsed.batchId,
        trainer_id: parsed.trainerId,
        day_of_week: parsed.dayOfWeek,
        start_time: parsed.startTime,
        end_time: parsed.endTime,
        delivery_mode: parsed.deliveryMode,
        location_or_link: parsed.locationOrLink,
        effective_from: parsed.effectiveFrom,
        effective_to: parsed.effectiveTo,
        is_active: parsed.isActive,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      const isConflict = (error?.message ?? "").toLowerCase().includes("conflict");
      throw new AppError(
        error?.message ?? "Failed to create timetable slot",
        isConflict ? "SCHEDULE_CONFLICT" : "CREATE_FAILED",
        isConflict ? 409 : 400
      );
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "create_timetable_slot",
      entityType: "timetable_slot",
      entityId: data.id,
      newData: { batch_id: parsed.batchId, trainer_id: parsed.trainerId, day_of_week: parsed.dayOfWeek },
    });

    revalidatePath("/timetable");
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Record an audited one-off class reschedule / trainer substitute event. */
export async function rescheduleTimetableSlotAction(
  input: RescheduleTimetableSlotInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("academics.timetable.manage");
    const parsed = rescheduleTimetableSlotSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("timetable_reschedules")
      .insert({
        timetable_slot_id: parsed.timetableSlotId,
        original_date: parsed.originalDate,
        new_date: parsed.newDate,
        new_start_time: parsed.newStartTime,
        new_end_time: parsed.newEndTime,
        new_trainer_id: parsed.newTrainerId,
        new_location_or_link: parsed.newLocationOrLink,
        reason: parsed.reason,
        rescheduled_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to record reschedule", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "reschedule_timetable_slot",
      entityType: "timetable_reschedule",
      entityId: data.id,
      newData: {
        timetable_slot_id: parsed.timetableSlotId,
        original_date: parsed.originalDate,
        new_date: parsed.newDate,
        reason: parsed.reason,
      },
    });

    revalidatePath("/timetable");
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Delete a recurring timetable slot. */
export async function deleteTimetableSlotAction(
  slotId: string
): Promise<ActionResult<{ deleted: true }>> {
  try {
    const actor = await requirePermission("academics.timetable.manage");
    const validId = uuidSchema.parse(slotId);
    const supabase = await createClient();

    const { error } = await supabase.from("timetable_slots").delete().eq("id", validId);
    if (error) {
      throw new AppError(error.message, "DELETE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "delete_timetable_slot",
      entityType: "timetable_slot",
      entityId: validId,
    });

    revalidatePath("/timetable");
    return { ok: true, data: { deleted: true } };
  } catch (error) {
    return toActionError(error);
  }
}
