"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getISTTodayISO } from "@/lib/utils/date";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import {
  getEnrollmentModulesChecklist,
  type ModuleProgressChecklistItem,
} from "./queries";
import {
  evaluateCertificationEligibility,
  issueCertificateSchema,
  toggleModuleProgressSchema,
  type ToggleModuleProgressInput,
} from "./schemas";

function revalidateProgressPaths(studentId?: string) {
  revalidatePath("/progress");
  revalidatePath("/academics");
  if (studentId) {
    revalidatePath(`/students/${studentId}`);
  }
}

/** Load curriculum module completion checklist for one student enrollment. */
export async function fetchEnrollmentModulesAction(
  enrollmentId: string
): Promise<ActionResult<{ courseTitle: string; modules: ModuleProgressChecklistItem[] }>> {
  try {
    await requireAnyPermission(["academics.progress.view", "academics:read"]);
    const validId = uuidSchema.parse(enrollmentId);
    const data = await getEnrollmentModulesChecklist(validId);
    if (!data) {
      throw new AppError("Enrollment not found or access denied", "NOT_FOUND", 404);
    }
    return { ok: true, data };
  } catch (error) {
    return toActionError(error);
  }
}

/** Toggle a syllabus module's completion state for an enrollment. */
export async function toggleModuleProgressAction(
  input: ToggleModuleProgressInput
): Promise<ActionResult<{ completed: boolean }>> {
  try {
    const actor = await requireAnyPermission([
      "academics.assessments.manage",
      "academics.batches.manage",
    ]);
    const parsed = toggleModuleProgressSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase.from("student_module_progress").upsert(
      {
        enrollment_id: parsed.enrollmentId,
        course_module_id: parsed.courseModuleId,
        is_completed: parsed.isCompleted,
        completed_at: parsed.isCompleted ? new Date().toISOString() : null,
        marked_by: actor.id,
        notes: parsed.notes,
      },
      { onConflict: "enrollment_id,course_module_id" }
    );

    if (error) {
      throw new AppError(error.message, "UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: parsed.isCompleted ? "complete_course_module" : "uncheck_course_module",
      entityType: "enrollment",
      entityId: parsed.enrollmentId,
      newData: { course_module_id: parsed.courseModuleId, is_completed: parsed.isCompleted },
    });

    revalidateProgressPaths();
    return { ok: true, data: { completed: parsed.isCompleted } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Verify certification criteria and issue a numbered EndowIT Academy certificate. */
export async function issueStudentCertificateAction(input: {
  enrollmentId: string;
}): Promise<ActionResult<{ certificateNumber: string }>> {
  try {
    const actor = await requirePermission("academics.certificates.manage");
    const parsed = issueCertificateSchema.parse(input);
    const supabase = await createClient();

    const { data: progressRow, error: progErr } = await supabase
      .from("student_progress_v")
      .select("*")
      .eq("enrollment_id", parsed.enrollmentId)
      .single();

    if (progErr || !progressRow) {
      throw new AppError("Enrollment progress not found or access denied", "NOT_FOUND", 404);
    }

    const row = progressRow as Record<string, unknown>;
    const attendancePct = Number(row.attendance_pct ?? 0);
    const totalModules = Number(row.total_modules ?? 0);
    const moduleCompletionPct = Number(row.module_completion_pct ?? 0);
    const assessmentAvgPct = Number(row.assessment_avg_pct ?? 0);

    const check = evaluateCertificationEligibility({
      enrollmentStatus: String(row.enrollment_status ?? "active"),
      attendancePct,
      totalModules,
      moduleCompletionPct,
      assessmentAvgPct,
    });

    if (!check.eligible) {
      throw new AppError(
        `Student is not yet eligible for certification: ${check.reasons.join("; ")}.`,
        "NOT_ELIGIBLE",
        409
      );
    }

    const { data: existingCert } = await supabase
      .from("student_certificates")
      .select("certificate_number")
      .eq("enrollment_id", parsed.enrollmentId)
      .maybeSingle();

    if (existingCert) {
      return { ok: true, data: { certificateNumber: existingCert.certificate_number } };
    }

    const istYear = getISTTodayISO().slice(0, 4);
    const certNumber = `CERT-${istYear}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    const { error: insertErr } = await supabase.from("student_certificates").insert({
      enrollment_id: parsed.enrollmentId,
      student_id: String(row.student_id),
      course_id: String(row.course_id),
      certificate_number: certNumber,
      issued_on: getISTTodayISO(),
      attendance_pct: attendancePct,
      assessment_avg_pct: assessmentAvgPct,
      module_completion_pct: moduleCompletionPct,
      status: "issued",
      issued_by: actor.id,
    });

    if (insertErr) {
      throw new AppError(insertErr.message, "ISSUE_CERT_FAILED", 400);
    }

    await supabase.from("student_activities").insert({
      student_id: String(row.student_id),
      actor_id: actor.id,
      activity_type: "certificate",
      summary: `Issued completion certificate ${certNumber}`,
      metadata: {
        certificate_number: certNumber,
        enrollment_id: parsed.enrollmentId,
        attendance_pct: attendancePct,
        assessment_avg_pct: assessmentAvgPct,
        module_completion_pct: moduleCompletionPct,
      },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "issue_certificate",
      entityType: "student_certificate",
      entityId: parsed.enrollmentId,
      newData: { certificate_number: certNumber, student_id: row.student_id },
    });

    revalidateProgressPaths(String(row.student_id));
    return { ok: true, data: { certificateNumber: certNumber } };
  } catch (error) {
    return toActionError(error);
  }
}
