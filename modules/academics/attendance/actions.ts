"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import {
  getAttendanceCorrections,
  getSessionRoster,
  type AttendanceCorrectionRow,
  type ClassSessionRow,
  type SessionRosterEntry,
} from "./queries";
import {
  bulkAttendanceSchema,
  correctAttendanceSchema,
  createClassSessionSchema,
  type BulkAttendanceInput,
  type CorrectAttendanceInput,
  type CreateClassSessionInput,
} from "./schemas";

function revalidateAttendancePaths() {
  revalidatePath("/attendance");
  revalidatePath("/progress");
  revalidatePath("/academics");
}

/** Create a class session for a batch (subject to branch & trainer ownership RLS). */
export async function createClassSessionAction(
  input: CreateClassSessionInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "academics.attendance.manage",
      "attendance:manage",
      "attendance:mark_own",
    ]);
    const parsed = createClassSessionSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("class_sessions")
      .insert({
        batch_id: parsed.batchId,
        session_date: parsed.sessionDate,
        start_time: parsed.startTime,
        end_time: parsed.endTime,
        topic: parsed.topic,
        trainer_id: parsed.trainerId ?? actor.id,
        delivery_mode: parsed.deliveryMode,
        location_or_link: parsed.locationOrLink,
        status: "scheduled",
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to schedule class session", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "create_class_session",
      entityType: "class_session",
      entityId: data.id,
      newData: { batch_id: parsed.batchId, session_date: parsed.sessionDate, topic: parsed.topic },
    });

    revalidateAttendancePaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Fetch active roster & marked attendance statuses for a class session. */
export async function fetchSessionRosterAction(
  sessionId: string
): Promise<ActionResult<{ session: ClassSessionRow; roster: SessionRosterEntry[] }>> {
  try {
    await requireAnyPermission([
      "academics.attendance.view",
      "academics.attendance.manage",
      "attendance:read",
      "attendance:mark_own",
    ]);
    const validId = uuidSchema.parse(sessionId);
    const data = await getSessionRoster(validId);
    if (!data) {
      throw new AppError("Class session not found or access denied", "NOT_FOUND", 404);
    }
    return { ok: true, data };
  } catch (error) {
    return toActionError(error);
  }
}

/**
 * Bulk mark/upsert session attendance inside an atomic locked transaction (`upsert_session_attendance_tx`).
 */
export async function bulkMarkAttendanceAction(
  input: BulkAttendanceInput
): Promise<ActionResult<{ count: number }>> {
  try {
    const actor = await requireAnyPermission([
      "academics.attendance.manage",
      "attendance:manage",
      "attendance:mark_own",
    ]);
    const parsed = bulkAttendanceSchema.parse(input);
    const supabase = await createClient();

    const payload = parsed.entries.map((entry) => ({
      enrollment_id: entry.enrollmentId,
      status: entry.status,
      remarks: entry.remarks ?? "",
    }));

    const { data, error } = await supabase.rpc("upsert_session_attendance_tx", {
      p_session_id: parsed.sessionId,
      p_entries: payload,
    });

    if (error) {
      throw new AppError(error.message, "MARK_ATTENDANCE_FAILED", 400);
    }

    // Mark session completed once attendance has been recorded
    await supabase
      .from("class_sessions")
      .update({ status: "completed" })
      .eq("id", parsed.sessionId)
      .eq("status", "scheduled");

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "bulk_mark_attendance",
      entityType: "class_session",
      entityId: parsed.sessionId,
      newData: { count: data ?? payload.length },
    });

    revalidateAttendancePaths();
    return { ok: true, data: { count: Number(data ?? payload.length) } };
  } catch (error) {
    return toActionError(error);
  }
}

/**
 * Atomically correct an existing attendance mark with row lock + immutable `attendance_corrections` audit record.
 */
export async function correctAttendanceAction(
  input: CorrectAttendanceInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "academics.attendance.manage",
      "attendance:manage",
    ]);
    const parsed = correctAttendanceSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase.rpc("correct_attendance_tx", {
      p_attendance_id: parsed.attendanceId,
      p_new_status: parsed.newStatus,
      p_new_remarks: parsed.newRemarks,
      p_reason: parsed.reason,
    });

    if (error) {
      throw new AppError(error.message, "CORRECTION_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "correct_attendance",
      entityType: "student_attendance",
      entityId: parsed.attendanceId,
      newData: { new_status: parsed.newStatus, reason: parsed.reason },
    });

    revalidateAttendancePaths();
    return { ok: true, data: { id: parsed.attendanceId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Fetch immutable correction history for one attendance record. */
export async function fetchAttendanceCorrectionsAction(
  attendanceId: string
): Promise<ActionResult<AttendanceCorrectionRow[]>> {
  try {
    await requireAnyPermission([
      "academics.attendance.view",
      "academics.attendance.manage",
      "attendance:read",
    ]);
    const validId = uuidSchema.parse(attendanceId);
    const rows = await getAttendanceCorrections(validId);
    return { ok: true, data: rows };
  } catch (error) {
    return toActionError(error);
  }
}
