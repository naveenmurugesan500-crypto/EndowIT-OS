"use server";

import { revalidatePath } from "next/cache";
import { requireAnyPermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { createClient } from "@/lib/supabase/server";
import { parseISTDateTimeInputToUTC } from "@/lib/utils/date";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  cancelFollowUpSchema,
  completeFollowUpSchema,
  createFollowUpSchema,
  rescheduleFollowUpSchema,
  type CompleteFollowUpInput,
  type CreateFollowUpInput,
  type RescheduleFollowUpInput,
} from "./schemas";

/** Create a follow-up in Asia/Kolkata with idempotency protection against duplicate submits. */
export async function createFollowUpAction(
  input: CreateFollowUpInput
): Promise<ActionResult<{ id: string; deduplicated: boolean }>> {
  try {
    const actor = await requireAnyPermission(["crm.followups.manage", "crm:create"]);
    const parsed = createFollowUpSchema.parse(input);
    const supabase = await createClient();

    // Idempotency guard
    const { data: existingIdem } = await supabase
      .from("follow_ups")
      .select("id")
      .eq("idempotency_key", parsed.idempotencyKey)
      .maybeSingle();

    if (existingIdem) {
      return { ok: true, data: { id: existingIdem.id, deduplicated: true } };
    }

    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("id, assigned_to")
      .eq("id", parsed.leadId)
      .single();

    if (leadErr || !lead) {
      throw new AppError("Lead not found or access denied", "NOT_FOUND", 404);
    }

    const canAssignAll = hasAnyPermission(actor, ["crm.leads.assign", "crm.leads.edit_all", "crm:update_all"]);
    const assignedTo =
      parsed.assignedTo && canAssignAll
        ? parsed.assignedTo
        : lead.assigned_to ?? actor.id;

    const scheduledUtc = parseISTDateTimeInputToUTC(parsed.scheduledAtIst);
    const reminderUtc = parsed.reminderAtIst
      ? parseISTDateTimeInputToUTC(parsed.reminderAtIst)
      : null;

    const { data: created, error } = await supabase
      .from("follow_ups")
      .insert({
        lead_id: parsed.leadId,
        assigned_to: assignedTo,
        scheduled_at: scheduledUtc,
        reminder_at: reminderUtc,
        channel: parsed.channel,
        status: "pending",
        notes: parsed.notes,
        idempotency_key: parsed.idempotencyKey,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !created) {
      if (error?.code === "23505") {
        const { data: dup } = await supabase
          .from("follow_ups")
          .select("id")
          .eq("idempotency_key", parsed.idempotencyKey)
          .single();
        if (dup) return { ok: true, data: { id: dup.id, deduplicated: true } };
      }
      throw new AppError(error?.message ?? "Failed to schedule follow-up", "CREATE_FAILED", 400);
    }

    await supabase.from("lead_activities").insert({
      lead_id: parsed.leadId,
      actor_id: actor.id,
      activity_type: "followup",
      summary: `Scheduled ${parsed.channel} follow-up`,
      metadata: { follow_up_id: created.id, scheduled_at: scheduledUtc },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "schedule_followup",
      entityType: "follow_up",
      entityId: created.id,
      newData: { lead_id: parsed.leadId, scheduled_at: scheduledUtc, channel: parsed.channel },
    });

    revalidatePath("/crm/follow-ups");
    revalidatePath(`/crm/leads/${parsed.leadId}`);
    revalidatePath("/crm/dashboard");
    return { ok: true, data: { id: created.id, deduplicated: false } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Mark a follow-up as completed with call outcome notes and activity trail. */
export async function completeFollowUpAction(
  input: CompleteFollowUpInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["crm.followups.manage", "crm:update"]);
    const parsed = completeFollowUpSchema.parse(input);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("follow_ups")
      .select("id, lead_id, status")
      .eq("id", parsed.followUpId)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Follow-up not found or access denied", "NOT_FOUND", 404);
    }

    const completedAt = new Date().toISOString();
    const { error } = await supabase
      .from("follow_ups")
      .update({
        status: "completed",
        outcome: parsed.outcome,
        notes: parsed.notes,
        completed_at: completedAt,
      })
      .eq("id", parsed.followUpId);

    if (error) throw new AppError(error.message, "UPDATE_FAILED", 400);

    await supabase.from("lead_activities").insert({
      lead_id: existing.lead_id,
      actor_id: actor.id,
      activity_type: "call",
      summary: `Completed follow-up: ${parsed.outcome}`,
      metadata: { follow_up_id: parsed.followUpId, outcome: parsed.outcome },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "complete_followup",
      entityType: "follow_up",
      entityId: parsed.followUpId,
      oldData: { status: existing.status },
      newData: { status: "completed", outcome: parsed.outcome },
    });

    revalidatePath("/crm/follow-ups");
    revalidatePath(`/crm/leads/${existing.lead_id}`);
    revalidatePath("/crm/dashboard");
    return { ok: true, data: { id: parsed.followUpId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Atomically reschedule a follow-up using DB transaction + idempotency key. */
export async function rescheduleFollowUpAction(
  input: RescheduleFollowUpInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["crm.followups.manage", "crm:update"]);
    const parsed = rescheduleFollowUpSchema.parse(input);
    const supabase = await createClient();

    const nextScheduledUtc = parseISTDateTimeInputToUTC(parsed.nextScheduledAtIst);
    const nextReminderUtc = parsed.nextReminderAtIst
      ? parseISTDateTimeInputToUTC(parsed.nextReminderAtIst)
      : null;

    const { data, error } = await supabase.rpc("reschedule_followup_tx", {
      p_followup_id: parsed.followUpId,
      p_next_scheduled_at: nextScheduledUtc,
      p_next_reminder_at: nextReminderUtc,
      p_notes: parsed.notes,
      p_idempotency_key: parsed.idempotencyKey,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to reschedule follow-up", "RESCHEDULE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "reschedule_followup",
      entityType: "follow_up",
      entityId: data.id,
      newData: { previous_id: parsed.followUpId, next_scheduled_at: nextScheduledUtc },
    });

    revalidatePath("/crm/follow-ups");
    revalidatePath(`/crm/leads/${data.lead_id}`);
    revalidatePath("/crm/dashboard");
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Cancel a pending follow-up and record audit history. */
export async function cancelFollowUpAction(input: {
  followUpId: string;
  reason?: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["crm.followups.manage", "crm:update"]);
    const parsed = cancelFollowUpSchema.parse(input);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("follow_ups")
      .select("id, lead_id, status")
      .eq("id", parsed.followUpId)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Follow-up not found or access denied", "NOT_FOUND", 404);
    }

    const { error } = await supabase
      .from("follow_ups")
      .update({
        status: "cancelled",
        outcome: parsed.reason ?? "Cancelled",
      })
      .eq("id", parsed.followUpId);

    if (error) throw new AppError(error.message, "CANCEL_FAILED", 400);

    await supabase.from("lead_activities").insert({
      lead_id: existing.lead_id,
      actor_id: actor.id,
      activity_type: "followup",
      summary: `Cancelled follow-up${parsed.reason ? `: ${parsed.reason}` : ""}`,
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "cancel_followup",
      entityType: "follow_up",
      entityId: parsed.followUpId,
      oldData: { status: existing.status },
      newData: { status: "cancelled", reason: parsed.reason },
    });

    revalidatePath("/crm/follow-ups");
    revalidatePath(`/crm/leads/${existing.lead_id}`);
    revalidatePath("/crm/dashboard");
    return { ok: true, data: { id: parsed.followUpId } };
  } catch (error) {
    return toActionError(error);
  }
}
