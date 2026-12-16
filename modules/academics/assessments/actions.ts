"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import {
  getAssessmentGradebook,
  type GradebookStudentRow,
} from "./queries";
import {
  createAssessmentSchema,
  recordMarksSchema,
  type CreateAssessmentInput,
  type RecordMarksInput,
} from "./schemas";

function revalidateAssessmentPaths() {
  revalidatePath("/assessments");
  revalidatePath("/progress");
  revalidatePath("/academics");
}

/** Create an assessment assigned to a batch (and optional syllabus module). */
export async function createAssessmentAction(
  input: CreateAssessmentInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("academics.assessments.manage");
    const parsed = createAssessmentSchema.parse(input);
    const supabase = await createClient();

    const { data: batch, error: batchErr } = await supabase
      .from("batches")
      .select("id, course_id")
      .eq("id", parsed.batchId)
      .single();

    if (batchErr || !batch) {
      throw new AppError("Batch not found or branch access denied", "NOT_FOUND", 404);
    }

    const { data, error } = await supabase
      .from("assessments")
      .insert({
        batch_id: parsed.batchId,
        course_id: batch.course_id,
        module_id: parsed.moduleId,
        title: parsed.title,
        assessment_type: parsed.assessmentType,
        max_marks: parsed.maxMarks,
        passing_marks: parsed.passingMarks,
        due_date: parsed.dueDate,
        instructions: parsed.instructions,
        status: parsed.status,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to create assessment", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "create_assessment",
      entityType: "assessment",
      entityId: data.id,
      newData: { batch_id: parsed.batchId, title: parsed.title, max_marks: parsed.maxMarks },
    });

    revalidateAssessmentPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Load assessment gradebook for interactive grading modal. */
export async function fetchAssessmentGradebookAction(assessmentId: string): Promise<
  ActionResult<{
    assessment: { id: string; title: string; max_marks: number; passing_marks: number };
    students: GradebookStudentRow[];
  }>
> {
  try {
    await requireAnyPermission(["academics.assessments.view", "academics:read"]);
    const validId = uuidSchema.parse(assessmentId);
    const data = await getAssessmentGradebook(validId);
    if (!data) {
      throw new AppError("Assessment not found or access denied", "NOT_FOUND", 404);
    }
    return { ok: true, data };
  } catch (error) {
    return toActionError(error);
  }
}

/** Record marks & statuses for one or more students on an assessment. */
export async function recordAssessmentMarksAction(
  input: RecordMarksInput
): Promise<ActionResult<{ count: number }>> {
  try {
    const actor = await requirePermission("academics.assessments.manage");
    const parsed = recordMarksSchema.parse(input);
    const supabase = await createClient();

    const { data: assessment, error: fetchErr } = await supabase
      .from("assessments")
      .select("id, max_marks, title")
      .eq("id", parsed.assessmentId)
      .single();

    if (fetchErr || !assessment) {
      throw new AppError("Assessment not found or access denied", "NOT_FOUND", 404);
    }

    for (const entry of parsed.entries) {
      if (
        entry.marksObtained !== null &&
        entry.marksObtained > Number(assessment.max_marks)
      ) {
        throw new AppError(
          `Marks obtained (${entry.marksObtained}) cannot exceed max marks (${assessment.max_marks}).`,
          "INVALID_MARKS",
          400
        );
      }
    }

    const nowIso = new Date().toISOString();
    const upsertRows = parsed.entries.map((entry) => ({
      assessment_id: parsed.assessmentId,
      student_id: entry.studentId,
      enrollment_id: entry.enrollmentId,
      marks_obtained: entry.marksObtained,
      status: entry.status,
      feedback: entry.feedback,
      graded_by: entry.status === "graded" ? actor.id : null,
      graded_at: entry.status === "graded" ? nowIso : null,
    }));

    const { error } = await supabase
      .from("assessment_submissions")
      .upsert(upsertRows, { onConflict: "assessment_id,student_id" });

    if (error) {
      throw new AppError(error.message, "SAVE_MARKS_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "record_assessment_marks",
      entityType: "assessment",
      entityId: parsed.assessmentId,
      newData: { graded_students: upsertRows.length },
    });

    revalidateAssessmentPaths();
    return { ok: true, data: { count: upsertRows.length } };
  } catch (error) {
    return toActionError(error);
  }
}
