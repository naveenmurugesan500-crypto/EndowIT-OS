"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  createCourseSchema,
  deleteCourseModuleSchema,
  toggleCourseStatusSchema,
  updateCourseSchema,
  upsertCourseModuleSchema,
  type CreateCourseInput,
  type UpdateCourseInput,
  type UpsertCourseModuleInput,
} from "./schemas";

function revalidateCoursesPaths() {
  revalidatePath("/courses");
  revalidatePath("/batches");
  revalidatePath("/enrollments");
  revalidatePath("/academics");
}

/** Create a new course with delivery mode, INR base fee, and syllabus details. */
export async function createCourseAction(
  input: CreateCourseInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.courses.manage", "academics:courses_manage"]);
    const parsed = createCourseSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("courses")
      .insert({
        code: parsed.code,
        title: parsed.title,
        category: parsed.category,
        duration_weeks: parsed.durationWeeks,
        base_fee_inr: parsed.baseFeeInr,
        delivery_mode: parsed.deliveryMode,
        description: parsed.description,
        syllabus_summary: parsed.syllabusSummary,
        syllabus_url: parsed.syllabusUrl,
        is_active: parsed.isActive,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      const msg = error?.code === "23505"
        ? `Course code "${parsed.code}" already exists.`
        : error?.message ?? "Failed to create course";
      throw new AppError(msg, "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "create_course",
      entityType: "course",
      entityId: data.id,
      newData: {
        code: parsed.code,
        title: parsed.title,
        base_fee_inr: parsed.baseFeeInr,
        delivery_mode: parsed.deliveryMode,
      },
    });

    revalidateCoursesPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Update course details, pricing, syllabus, or active state. */
export async function updateCourseAction(
  input: UpdateCourseInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.courses.manage", "academics:courses_manage"]);
    const parsed = updateCourseSchema.parse(input);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("courses")
      .select("id, code, title, base_fee_inr, delivery_mode, is_active")
      .eq("id", parsed.courseId)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Course not found", "NOT_FOUND", 404);
    }

    const { error } = await supabase
      .from("courses")
      .update({
        code: parsed.code,
        title: parsed.title,
        category: parsed.category,
        duration_weeks: parsed.durationWeeks,
        base_fee_inr: parsed.baseFeeInr,
        delivery_mode: parsed.deliveryMode,
        description: parsed.description,
        syllabus_summary: parsed.syllabusSummary,
        syllabus_url: parsed.syllabusUrl,
        is_active: parsed.isActive,
      })
      .eq("id", parsed.courseId);

    if (error) {
      const msg = error.code === "23505"
        ? `Course code "${parsed.code}" is already in use.`
        : error.message;
      throw new AppError(msg, "UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "update_course",
      entityType: "course",
      entityId: parsed.courseId,
      oldData: existing,
      newData: {
        code: parsed.code,
        title: parsed.title,
        base_fee_inr: parsed.baseFeeInr,
        delivery_mode: parsed.deliveryMode,
        is_active: parsed.isActive,
      },
    });

    revalidateCoursesPaths();
    return { ok: true, data: { id: parsed.courseId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Toggle course active/inactive status. */
export async function toggleCourseStatusAction(input: {
  courseId: string;
  isActive: boolean;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.courses.manage", "academics:courses_manage"]);
    const parsed = toggleCourseStatusSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase
      .from("courses")
      .update({ is_active: parsed.isActive })
      .eq("id", parsed.courseId);

    if (error) {
      throw new AppError(error.message, "UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: parsed.isActive ? "activate_course" : "deactivate_course",
      entityType: "course",
      entityId: parsed.courseId,
      newData: { is_active: parsed.isActive },
    });

    revalidateCoursesPaths();
    return { ok: true, data: { id: parsed.courseId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Add or update a structured curriculum module under a course. */
export async function upsertCourseModuleAction(
  input: UpsertCourseModuleInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.courses.manage", "academics:courses_manage"]);
    const parsed = upsertCourseModuleSchema.parse(input);
    const supabase = await createClient();

    if (parsed.moduleId) {
      const { error } = await supabase
        .from("course_modules")
        .update({
          module_order: parsed.moduleOrder,
          title: parsed.title,
          description: parsed.description,
          duration_hours: parsed.durationHours,
          is_active: parsed.isActive,
        })
        .eq("id", parsed.moduleId)
        .eq("course_id", parsed.courseId);

      if (error) {
        const msg = error.code === "23505"
          ? `Module order #${parsed.moduleOrder} is already assigned in this course.`
          : error.message;
        throw new AppError(msg, "UPDATE_FAILED", 400);
      }

      await writeAuditLog({
        actorId: actor.id,
        module: "academics",
        action: "update_course_module",
        entityType: "course_module",
        entityId: parsed.moduleId,
        newData: { course_id: parsed.courseId, module_order: parsed.moduleOrder, title: parsed.title },
      });

      revalidateCoursesPaths();
      return { ok: true, data: { id: parsed.moduleId } };
    }

    const { data, error } = await supabase
      .from("course_modules")
      .insert({
        course_id: parsed.courseId,
        module_order: parsed.moduleOrder,
        title: parsed.title,
        description: parsed.description,
        duration_hours: parsed.durationHours,
        is_active: parsed.isActive,
      })
      .select("id")
      .single();

    if (error || !data) {
      const msg = error?.code === "23505"
        ? `Module order #${parsed.moduleOrder} already exists in this course.`
        : error?.message ?? "Failed to add module";
      throw new AppError(msg, "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "add_course_module",
      entityType: "course_module",
      entityId: data.id,
      newData: { course_id: parsed.courseId, module_order: parsed.moduleOrder, title: parsed.title },
    });

    revalidateCoursesPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Delete a curriculum module from a course. */
export async function deleteCourseModuleAction(input: {
  moduleId: string;
  courseId: string;
}): Promise<ActionResult<{ deleted: true }>> {
  try {
    const actor = await requireAnyPermission(["academics.courses.manage", "academics:courses_manage"]);
    const parsed = deleteCourseModuleSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase
      .from("course_modules")
      .delete()
      .eq("id", parsed.moduleId)
      .eq("course_id", parsed.courseId);

    if (error) {
      throw new AppError(error.message, "DELETE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "delete_course_module",
      entityType: "course_module",
      entityId: parsed.moduleId,
      oldData: { course_id: parsed.courseId },
    });

    revalidateCoursesPaths();
    return { ok: true, data: { deleted: true } };
  } catch (error) {
    return toActionError(error);
  }
}
