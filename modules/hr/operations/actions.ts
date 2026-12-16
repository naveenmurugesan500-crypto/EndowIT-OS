"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission, requireAuth, requirePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { writeAuditLog } from "@/lib/auth/audit";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import {
  performanceCycleSchema,
  performanceReviewSchema,
  reimbursementCreateSchema,
  reimbursementPaySchema,
} from "@/modules/hr/validations";
import { resolveRatingBand } from "@/modules/hr/utils";
import { revalidateHrPaths } from "@/modules/hr/shared";

/** Submit an employee expense reimbursement claim. */
export async function submitReimbursementAction(
  input: z.input<typeof reimbursementCreateSchema>
): Promise<ActionResult<{ id: string; claimNumber: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.reimbursements.manage", "hr.reimbursements.approve"]);
    const parsed = reimbursementCreateSchema.parse(input);
    const supabase = await createClient();

    const { data: emp, error: empErr } = await supabase
      .from("employees")
      .select("id, branch_id, profile_id")
      .eq("id", parsed.employeeId)
      .single();

    if (empErr || !emp) {
      throw new AppError("Employee not found or branch access denied", "NOT_FOUND", 404);
    }

    if (!hasPermission(actor, "hr.reimbursements.approve") && emp.profile_id !== actor.id) {
      throw new AppError("You can only submit reimbursement claims for yourself", "FORBIDDEN", 403);
    }

    const { data, error } = await supabase
      .from("employee_reimbursements")
      .insert({
        employee_id: emp.id,
        branch_id: emp.branch_id,
        claim_date: parsed.claimDate,
        category: parsed.category,
        title: parsed.title,
        description: parsed.description || null,
        amount_inr: parsed.amountInr,
        status: "pending",
        created_by: actor.id,
      })
      .select("id, claim_number")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to submit claim", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "submit_reimbursement",
      entityType: "employee_reimbursement",
      entityId: data.id,
      newData: {
        claim_number: data.claim_number,
        employee_id: emp.id,
        amount_inr: parsed.amountInr,
      },
    });

    revalidateHrPaths(emp.id);
    return { ok: true, data: { id: data.id, claimNumber: data.claim_number } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Approve (for next payroll run or direct payout) or reject a pending reimbursement claim. */
export async function reviewReimbursementStatusAction(input: {
  reimbursementId: string;
  decision: "approved" | "rejected";
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.reimbursements.approve");
    const id = uuidSchema.parse(input.reimbursementId);
    const decision = z.enum(["approved", "rejected"]).parse(input.decision);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("employee_reimbursements")
      .update({
        status: decision,
        approved_by: actor.id,
        approved_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("status", "pending")
      .select("id, employee_id, claim_number")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Pending claim not found", "UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: `reimbursement_${decision}`,
      entityType: "employee_reimbursement",
      entityId: data.id,
      newData: { claim_number: data.claim_number, status: decision },
    });

    revalidateHrPaths(data.employee_id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Directly settle an expense reimbursement from a bank account via Finance GL (DR 5210 / CR Bank). */
export async function payReimbursementDirectAction(
  input: z.input<typeof reimbursementPaySchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.reimbursements.approve");
    const parsed = reimbursementPaySchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("pay_reimbursement_tx", {
      p_reimbursement_id: parsed.reimbursementId,
      p_bank_account_id: parsed.bankAccountId,
      p_pay_date: parsed.payDate,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to disburse reimbursement", "PAY_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "pay_reimbursement",
      entityType: "employee_reimbursement",
      entityId: data.id,
      newData: {
        claim_number: data.claim_number,
        amount_inr: data.amount_inr,
        journal_entry_id: data.journal_entry_id,
      },
    });

    revalidateHrPaths(data.employee_id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Create a new performance appraisal cycle. */
export async function createPerformanceCycleAction(
  input: z.input<typeof performanceCycleSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.performance.manage");
    const parsed = performanceCycleSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("performance_cycles")
      .insert({
        code: parsed.code,
        name: parsed.name,
        start_date: parsed.startDate,
        end_date: parsed.endDate,
        status: parsed.status,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to create appraisal cycle", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "create_performance_cycle",
      entityType: "performance_cycle",
      entityId: data.id,
      newData: { code: parsed.code, name: parsed.name },
    });

    revalidateHrPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Submit or update an employee performance appraisal for a cycle. */
export async function submitPerformanceReviewAction(
  input: z.input<typeof performanceReviewSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.performance.manage");
    const parsed = performanceReviewSchema.parse(input);
    const supabase = await createClient();

    const { data: emp, error: empErr } = await supabase
      .from("employees")
      .select("id, branch_id")
      .eq("id", parsed.employeeId)
      .single();

    if (empErr || !emp) {
      throw new AppError("Employee not found or branch access denied", "NOT_FOUND", 404);
    }

    const ratingBand = resolveRatingBand(parsed.ratingScore);

    const { data, error } = await supabase
      .from("performance_reviews")
      .upsert(
        {
          cycle_id: parsed.cycleId,
          employee_id: emp.id,
          branch_id: emp.branch_id,
          reviewer_id: actor.id,
          goals_summary: parsed.goalsSummary,
          achievements: parsed.achievements || null,
          rating_score: parsed.ratingScore,
          rating_band: ratingBand,
          recommended_increment_pct: parsed.recommendedIncrementPct,
          reviewer_comments: parsed.reviewerComments || null,
          status: parsed.status,
        },
        { onConflict: "cycle_id,employee_id" }
      )
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to save performance review", "SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "submit_performance_review",
      entityType: "performance_review",
      entityId: data.id,
      newData: {
        employee_id: emp.id,
        rating_score: parsed.ratingScore,
        rating_band: ratingBand,
        recommended_increment_pct: parsed.recommendedIncrementPct,
      },
    });

    revalidateHrPaths(emp.id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Acknowledge a submitted performance review. */
export async function acknowledgePerformanceReviewAction(
  reviewId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAuth();
    const id = uuidSchema.parse(reviewId);
    const supabase = await createClient();

    const { data: rev, error: revErr } = await supabase
      .from("performance_reviews")
      .select("id, employee_id")
      .eq("id", id)
      .single();

    if (revErr || !rev) {
      throw new AppError("Performance review not found", "NOT_FOUND", 404);
    }

    const { data: emp } = await supabase
      .from("employees")
      .select("profile_id")
      .eq("id", rev.employee_id)
      .single();

    if (emp?.profile_id !== actor.id && !hasPermission(actor, "hr.performance.manage")) {
      throw new AppError("Not authorized to acknowledge this review", "FORBIDDEN", 403);
    }

    const { error } = await supabase
      .from("performance_reviews")
      .update({ status: "acknowledged", acknowledged_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      throw new AppError(error.message, "UPDATE_FAILED", 400);
    }

    revalidateHrPaths(rev.employee_id);
    return { ok: true, data: { id } };
  } catch (error) {
    return toActionError(error);
  }
}
