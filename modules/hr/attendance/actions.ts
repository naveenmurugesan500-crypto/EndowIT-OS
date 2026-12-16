"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { writeAuditLog } from "@/lib/auth/audit";
import { parseISTDateTimeInputToUTC } from "@/lib/utils/date";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import {
  bulkAttendanceMarkSchema,
  clockAttendanceSchema,
  leaveApplySchema,
  leaveReviewSchema,
  staffAttendanceMarkSchema,
} from "@/modules/hr/validations";
import { calculateLeaveDaysCount } from "@/modules/hr/utils";
import { revalidateHrPaths } from "@/modules/hr/shared";

/** Clock employee check-in or check-out with shift late/early/overtime calculation. */
export async function clockStaffAttendanceAction(
  input: z.input<typeof clockAttendanceSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "hr.attendance.self",
      "hr.attendance.manage",
      "hr:update",
    ]);
    const parsed = clockAttendanceSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("clock_staff_attendance_tx", {
      p_employee_id: parsed.employeeId,
      p_attendance_date: parsed.attendanceDate,
      p_mode: parsed.mode,
      p_timestamp: new Date().toISOString(),
      p_notes: parsed.notes || null,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to log attendance clock event", "CLOCK_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: `attendance_${parsed.mode}`,
      entityType: "staff_attendance",
      entityId: data.id,
      newData: {
        employee_id: parsed.employeeId,
        attendance_date: parsed.attendanceDate,
        late_minutes: data.late_minutes,
        overtime_minutes: data.overtime_minutes,
      },
    });

    revalidateHrPaths(parsed.employeeId);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Manually mark or adjust an employee's attendance record for a date. */
export async function markStaffAttendanceAction(
  input: z.input<typeof staffAttendanceMarkSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.attendance.manage", "hr:update"]);
    const parsed = staffAttendanceMarkSchema.parse(input);
    const supabase = await createClient();

    const { data: emp, error: empErr } = await supabase
      .from("employees")
      .select("id, branch_id, shift_id")
      .eq("id", parsed.employeeId)
      .single();

    if (empErr || !emp) {
      throw new AppError("Employee not found or branch access denied", "NOT_FOUND", 404);
    }

    const checkInIso = parsed.checkInTime
      ? parseISTDateTimeInputToUTC(`${parsed.attendanceDate}T${parsed.checkInTime.slice(0, 5)}`)
      : null;
    const checkOutIso = parsed.checkOutTime
      ? parseISTDateTimeInputToUTC(`${parsed.attendanceDate}T${parsed.checkOutTime.slice(0, 5)}`)
      : null;

    let workingMinutes = 0;
    if (checkInIso && checkOutIso) {
      const diffMins = Math.floor(
        (new Date(checkOutIso).getTime() - new Date(checkInIso).getTime()) / 60000
      );
      workingMinutes = Math.max(diffMins, 0);
    } else if (parsed.status === "present") {
      workingMinutes = 480;
    } else if (parsed.status === "half_day") {
      workingMinutes = 240;
    }

    const { data, error } = await supabase
      .from("staff_attendance")
      .upsert(
        {
          employee_id: emp.id,
          branch_id: emp.branch_id,
          shift_id: emp.shift_id,
          attendance_date: parsed.attendanceDate,
          check_in: checkInIso,
          check_out: checkOutIso,
          status: parsed.status,
          working_minutes: workingMinutes,
          overtime_minutes: parsed.overtimeMinutes,
          notes: parsed.notes || null,
          marked_by: actor.id,
        },
        { onConflict: "employee_id,attendance_date" }
      )
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to mark attendance", "SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "mark_staff_attendance",
      entityType: "staff_attendance",
      entityId: data.id,
      newData: {
        employee_id: emp.id,
        attendance_date: parsed.attendanceDate,
        status: parsed.status,
      },
    });

    revalidateHrPaths(emp.id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Bulk mark attendance statuses for a branch on a given date. */
export async function bulkMarkStaffAttendanceAction(
  input: z.input<typeof bulkAttendanceMarkSchema>
): Promise<ActionResult<{ count: number }>> {
  try {
    const actor = await requireAnyPermission(["hr.attendance.manage", "hr:update"]);
    const parsed = bulkAttendanceMarkSchema.parse(input);
    const supabase = await createClient();

    const rows = parsed.entries.map((entry) => ({
      employee_id: entry.employeeId,
      branch_id: parsed.branchId,
      attendance_date: parsed.attendanceDate,
      status: entry.status,
      working_minutes:
        entry.status === "present" ? 480 : entry.status === "half_day" ? 240 : 0,
      overtime_minutes: entry.overtimeMinutes,
      notes: entry.notes || null,
      marked_by: actor.id,
    }));

    const { error } = await supabase
      .from("staff_attendance")
      .upsert(rows, { onConflict: "employee_id,attendance_date" });

    if (error) {
      throw new AppError(error.message, "BULK_ATTENDANCE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "bulk_mark_staff_attendance",
      entityType: "staff_attendance",
      newData: {
        branch_id: parsed.branchId,
        attendance_date: parsed.attendanceDate,
        count: rows.length,
      },
    });

    revalidateHrPaths();
    return { ok: true, data: { count: rows.length } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Submit a leave request excluding weekly offs/holidays and preventing date overlaps. */
export async function applyLeaveAction(
  input: z.input<typeof leaveApplySchema>
): Promise<ActionResult<{ id: string; daysCount: number }>> {
  try {
    const actor = await requireAnyPermission(["hr.leave.apply", "hr.leave.approve", "hr:create"]);
    const parsed = leaveApplySchema.parse(input);
    const supabase = await createClient();

    const { data: emp, error: empErr } = await supabase
      .from("employees")
      .select("id, branch_id, shift_id, profile_id")
      .eq("id", parsed.employeeId)
      .single();

    if (empErr || !emp) {
      throw new AppError("Employee not found or branch access denied", "NOT_FOUND", 404);
    }

    const canApprove =
      hasPermission(actor, "hr.leave.approve") || hasPermission(actor, "hr:create");
    if (!canApprove && emp.profile_id !== actor.id) {
      throw new AppError("You can only submit leave requests for your own profile", "FORBIDDEN", 403);
    }

    const [{ data: leaveType }, { data: shift }, { data: holidays }] = await Promise.all([
      supabase
        .from("leave_types")
        .select("id, code, name, is_paid")
        .eq("id", parsed.leaveTypeId)
        .single(),
      emp.shift_id
        ? supabase.from("work_shifts").select("weekly_off_days").eq("id", emp.shift_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("hr_holidays")
        .select("holiday_date")
        .eq("is_active", true)
        .or(`branch_id.is.null,branch_id.eq.${emp.branch_id}`),
    ]);

    if (!leaveType) {
      throw new AppError("Selected leave type not found", "INVALID_LEAVE_TYPE", 400);
    }

    const weeklyOffs = (shift?.weekly_off_days as number[] | null) ?? [0];
    const holidayDates = (holidays ?? []).map((h) => h.holiday_date as string);
    const daysCount = calculateLeaveDaysCount(
      parsed.startDate,
      parsed.endDate,
      weeklyOffs,
      holidayDates
    );

    if (daysCount <= 0) {
      throw new AppError(
        "Selected dates fall entirely on weekly offs or declared holidays",
        "NO_WORKING_DAYS",
        400
      );
    }

    const mappedLegacyCode = ["casual", "sick", "earned", "unpaid", "comp_off"].includes(
      leaveType.code
    )
      ? leaveType.code
      : leaveType.is_paid
        ? "casual"
        : "unpaid";

    const { data, error } = await supabase
      .from("leave_requests")
      .insert({
        employee_id: emp.id,
        branch_id: emp.branch_id,
        leave_type_id: leaveType.id,
        leave_type: mappedLegacyCode,
        start_date: parsed.startDate,
        end_date: parsed.endDate,
        days_count: daysCount,
        is_paid: leaveType.is_paid,
        reason: parsed.reason,
        status: "pending",
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to apply for leave", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "apply_leave",
      entityType: "leave_request",
      entityId: data.id,
      newData: {
        employee_id: emp.id,
        leave_type: leaveType.name,
        days_count: daysCount,
        start_date: parsed.startDate,
        end_date: parsed.endDate,
      },
    });

    revalidateHrPaths(emp.id);
    return { ok: true, data: { id: data.id, daysCount } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Atomically approve or reject a pending leave request via PostgreSQL transaction RPC. */
export async function reviewLeaveRequestAction(
  input: z.input<typeof leaveReviewSchema>
): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.leave.approve", "hr:approve"]);
    const parsed = leaveReviewSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("review_leave_request_tx", {
      p_leave_request_id: parsed.leaveRequestId,
      p_decision: parsed.decision,
      p_review_notes: parsed.reviewNotes || null,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to review leave request", "REVIEW_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: `leave_${parsed.decision}`,
      entityType: "leave_request",
      entityId: data.id,
      newData: { status: data.status, review_notes: parsed.reviewNotes || null },
    });

    revalidateHrPaths(data.employee_id);
    return { ok: true, data: { id: data.id, status: data.status } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Allow an employee to cancel their own pending leave application. */
export async function cancelOwnLeaveAction(
  leaveRequestId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.leave.apply", "hr.leave.approve"]);
    const id = uuidSchema.parse(leaveRequestId);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("leave_requests")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("status", "pending")
      .select("id, employee_id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Unable to cancel leave request", "CANCEL_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "cancel_leave",
      entityType: "leave_request",
      entityId: data.id,
    });

    revalidateHrPaths(data.employee_id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}
