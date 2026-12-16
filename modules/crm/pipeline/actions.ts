"use server";

import { revalidatePath } from "next/cache";
import { requireAnyPermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { createClient } from "@/lib/supabase/server";
import { getISTTodayISO } from "@/lib/utils/date";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  convertLeadToStudentSchema,
  transitionStageSchema,
  type ConvertLeadToStudentInput,
  type TransitionStageInput,
} from "./schemas";

/** Move a lead between pipeline stages using atomic RPC + audit logging. */
export async function transitionLeadStageAction(
  input: TransitionStageInput
): Promise<ActionResult<{ id: string; stage: string }>> {
  try {
    const actor = await requireAnyPermission([
      "crm.pipeline.manage",
      "crm.leads.edit_all",
      "crm:update",
    ]);
    const parsed = transitionStageSchema.parse(input);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("leads")
      .select("id, stage, assigned_to, created_by")
      .eq("id", parsed.leadId)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Lead not found or access denied", "NOT_FOUND", 404);
    }

    const canEditAll = hasAnyPermission(actor, ["crm.leads.edit_all", "crm:update_all"]);
    const isOwner =
      existing.assigned_to === actor.id ||
      (existing.assigned_to === null && existing.created_by === actor.id);

    if (!canEditAll && !isOwner) {
      throw new AppError("You can only move leads assigned to you", "FORBIDDEN", 403);
    }

    const { data: updated, error } = await supabase.rpc("transition_lead_stage_tx", {
      p_lead_id: parsed.leadId,
      p_to_stage: parsed.toStage,
      p_reason: parsed.reason,
    });

    if (error) {
      throw new AppError(error.message, "STAGE_TRANSITION_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "stage_change",
      entityType: "lead",
      entityId: parsed.leadId,
      oldData: { stage: existing.stage },
      newData: { stage: parsed.toStage, reason: parsed.reason },
    });

    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      try {
        const { evaluateAutomationRulesForLead } = await import("@/modules/marketing/capture");
        await evaluateAutomationRulesForLead({
          triggerEvent: "lead.stage_changed",
          leadId: parsed.leadId,
          stageValue: parsed.toStage,
          actorId: actor.id,
          db: supabase,
        });
      } catch {
        // Non-blocking automation dispatch
      }
    }

    revalidatePath("/crm/pipeline");
    revalidatePath("/crm");
    revalidatePath(`/crm/leads/${parsed.leadId}`);
    revalidatePath("/crm/dashboard");
    return {
      ok: true,
      data: { id: parsed.leadId, stage: updated?.stage ?? parsed.toStage },
    };
  } catch (error) {
    return toActionError(error);
  }
}

/**
 * Convert an interested/won lead into a Student record while preventing duplicate student creation.
 * Requires both pipeline/lead edit permission and students:create permission.
 */
export async function convertLeadToStudentAction(
  input: ConvertLeadToStudentInput
): Promise<ActionResult<{ studentId: string; studentCode: string; alreadyExisted: boolean }>> {
  try {
    const actor = await requireAnyPermission(["students:create", "crm.leads.edit_all"]);
    const parsed = convertLeadToStudentSchema.parse(input);
    const supabase = await createClient();

    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("id, lead_code, full_name, email, phone, city, stage, converted_student_id, assigned_to, created_by")
      .eq("id", parsed.leadId)
      .single();

    if (leadErr || !lead) {
      throw new AppError("Lead not found or access denied", "NOT_FOUND", 404);
    }

    // Check existing student link to prevent duplicate conversion
    if (lead.converted_student_id) {
      const { data: existingStudent } = await supabase
        .from("students")
        .select("id, student_code")
        .eq("id", lead.converted_student_id)
        .maybeSingle();

      if (existingStudent) {
        return {
          ok: true,
          data: {
            studentId: existingStudent.id,
            studentCode: existingStudent.student_code,
            alreadyExisted: true,
          },
        };
      }
    }

    const { data: dupByLeadId } = await supabase
      .from("students")
      .select("id, student_code")
      .eq("lead_id", lead.id)
      .maybeSingle();

    if (dupByLeadId) {
      await supabase
        .from("leads")
        .update({
          converted_student_id: dupByLeadId.id,
          converted_at: new Date().toISOString(),
          stage: "enrolled",
        })
        .eq("id", lead.id);

      return {
        ok: true,
        data: {
          studentId: dupByLeadId.id,
          studentCode: dupByLeadId.student_code,
          alreadyExisted: true,
        },
      };
    }

    const todayIst = getISTTodayISO();
    const { data: generatedCode, error: codeErr } = await supabase.rpc("generate_student_code");
    if (codeErr || !generatedCode) {
      throw new AppError(codeErr?.message ?? "Failed to generate student code", "CODE_GEN_FAILED", 500);
    }
    const studentCode = String(generatedCode);

    const { data: createdStudent, error: studentErr } = await supabase
      .from("students")
      .insert({
        student_code: studentCode,
        full_name: lead.full_name,
        email: lead.email,
        phone: lead.phone,
        city: lead.city,
        lead_id: lead.id,
        status: "active",
        joined_at: todayIst,
        created_by: actor.id,
      })
      .select("id, student_code")
      .single();

    if (studentErr || !createdStudent) {
      if (studentErr?.code === "23505") {
        throw new AppError(
          "A student record has already been created for this lead.",
          "DUPLICATE_CONVERSION",
          409
        );
      }
      throw new AppError(studentErr?.message ?? "Failed to create student", "CONVERSION_FAILED", 400);
    }

    if (lead.stage !== "enrolled") {
      await supabase.rpc("transition_lead_stage_tx", {
        p_lead_id: lead.id,
        p_to_stage: "enrolled",
        p_reason: parsed.notes ?? `Converted to student ${createdStudent.student_code}`,
      });
    }

    await supabase
      .from("leads")
      .update({
        converted_student_id: createdStudent.id,
        converted_at: new Date().toISOString(),
      })
      .eq("id", lead.id);

    await supabase.from("lead_activities").insert({
      lead_id: lead.id,
      actor_id: actor.id,
      activity_type: "conversion",
      summary: `Converted lead to Student ${createdStudent.student_code}`,
      metadata: { student_id: createdStudent.id, student_code: createdStudent.student_code },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "convert_to_student",
      entityType: "lead",
      entityId: lead.id,
      newData: {
        student_id: createdStudent.id,
        student_code: createdStudent.student_code,
      },
    });

    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      try {
        const { evaluateAutomationRulesForLead } = await import("@/modules/marketing/capture");
        await evaluateAutomationRulesForLead({
          triggerEvent: "student.converted",
          leadId: lead.id,
          idempotencyBase: createdStudent.id,
          actorId: actor.id,
          db: supabase,
        });
      } catch {
        // Non-blocking conversion onboarding hook
      }
    }

    revalidatePath("/crm/pipeline");
    revalidatePath("/crm");
    revalidatePath(`/crm/leads/${lead.id}`);
    revalidatePath("/crm/dashboard");
    revalidatePath("/crm/campaigns");
    return {
      ok: true,
      data: {
        studentId: createdStudent.id,
        studentCode: createdStudent.student_code,
        alreadyExisted: false,
      },
    };
  } catch (error) {
    return toActionError(error);
  }
}
