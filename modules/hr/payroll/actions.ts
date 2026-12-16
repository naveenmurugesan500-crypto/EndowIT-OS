"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { writeAuditLog } from "@/lib/auth/audit";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  approvePayrollBatchSchema,
  generatePayrollBatchSchema,
  payPayrollBatchSchema,
  reversePayrollBatchSchema,
  salaryAdvanceDisburseSchema,
  salaryAdvanceRequestSchema,
  salaryStructureSchema,
  updatePayrollRunAdjustmentSchema,
} from "@/modules/hr/validations";
import { roundInr } from "@/modules/hr/utils";
import { revalidateHrPaths } from "@/modules/hr/shared";
import { dispatchBatchPayslipEmails } from "@/modules/hr/payslips/actions";

/** Create or revise an employee's active salary structure template. */
export async function saveSalaryStructureAction(
  input: z.input<typeof salaryStructureSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.salary.manage");
    const parsed = salaryStructureSchema.parse(input);
    const supabase = await createClient();

    const { data: emp, error: empErr } = await supabase
      .from("employees")
      .select("id, branch_id")
      .eq("id", parsed.employeeId)
      .single();

    if (empErr || !emp) {
      throw new AppError("Employee not found or branch access denied", "NOT_FOUND", 404);
    }

    // Close existing active structure before activating the new one
    await supabase
      .from("salary_structures")
      .update({ is_active: false, effective_to: parsed.effectiveFrom })
      .eq("employee_id", emp.id)
      .eq("is_active", true);

    const { data, error } = await supabase
      .from("salary_structures")
      .insert({
        employee_id: emp.id,
        branch_id: emp.branch_id,
        effective_from: parsed.effectiveFrom,
        basic_inr: parsed.basicInr,
        hra_inr: parsed.hraInr,
        conveyance_inr: parsed.conveyanceInr,
        special_allowance_inr: parsed.specialAllowanceInr,
        pf_employee_inr: parsed.pfEmployeeInr,
        pt_inr: parsed.ptInr,
        tds_inr: parsed.tdsInr,
        other_deductions_inr: parsed.otherDeductionsInr,
        is_active: true,
        notes: parsed.notes || null,
        created_by: actor.id,
      })
      .select("id, gross_salary_inr")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to save salary structure", "SAVE_FAILED", 400);
    }

    await supabase
      .from("employees")
      .update({ base_salary_inr: data.gross_salary_inr })
      .eq("id", emp.id);

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "save_salary_structure",
      entityType: "salary_structure",
      entityId: data.id,
      newData: {
        employee_id: emp.id,
        effective_from: parsed.effectiveFrom,
        gross_salary_inr: data.gross_salary_inr,
      },
    });

    revalidateHrPaths(emp.id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Submit a staff salary advance request (self or HR). */
export async function requestSalaryAdvanceAction(
  input: z.input<typeof salaryAdvanceRequestSchema>
): Promise<ActionResult<{ id: string; advanceNumber: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.salary.manage", "hr.attendance.self", "hr:create"]);
    const parsed = salaryAdvanceRequestSchema.parse(input);
    const supabase = await createClient();

    const { data: emp, error: empErr } = await supabase
      .from("employees")
      .select("id, branch_id, profile_id")
      .eq("id", parsed.employeeId)
      .single();

    if (empErr || !emp) {
      throw new AppError("Employee not found or branch access denied", "NOT_FOUND", 404);
    }

    if (!hasPermission(actor, "hr.salary.manage") && emp.profile_id !== actor.id) {
      throw new AppError("Only HR can request advances for other employees", "FORBIDDEN", 403);
    }

    const { data, error } = await supabase
      .from("salary_advances")
      .insert({
        employee_id: emp.id,
        branch_id: emp.branch_id,
        request_date: parsed.requestDate,
        amount_inr: parsed.amountInr,
        monthly_installment_inr: Math.min(parsed.monthlyInstallmentInr, parsed.amountInr),
        reason: parsed.reason,
        status: "pending",
        created_by: actor.id,
      })
      .select("id, advance_number")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to create salary advance", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "request_salary_advance",
      entityType: "salary_advance",
      entityId: data.id,
      newData: {
        advance_number: data.advance_number,
        employee_id: emp.id,
        amount_inr: parsed.amountInr,
      },
    });

    revalidateHrPaths(emp.id);
    return { ok: true, data: { id: data.id, advanceNumber: data.advance_number } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Approve & disburse a pending salary advance through Finance GL (DR 1410 / CR Bank). */
export async function disburseSalaryAdvanceAction(
  input: z.input<typeof salaryAdvanceDisburseSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.salary.manage", "hr.payroll.approve"]);
    const parsed = salaryAdvanceDisburseSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("disburse_salary_advance_tx", {
      p_advance_id: parsed.advanceId,
      p_bank_account_id: parsed.bankAccountId,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to disburse salary advance", "DISBURSE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "disburse_salary_advance",
      entityType: "salary_advance",
      entityId: data.id,
      newData: {
        advance_number: data.advance_number,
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

/** Generate a monthly draft payroll batch for a branch via transactional SQL RPC. */
export async function generatePayrollBatchAction(
  input: z.input<typeof generatePayrollBatchSchema>
): Promise<ActionResult<{ id: string; batchNumber: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.payroll.manage", "hr:payroll_manage"]);
    const parsed = generatePayrollBatchSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("generate_payroll_batch_tx", {
      p_branch_id: parsed.branchId,
      p_month_year: parsed.monthYear,
      p_notes: parsed.notes || null,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to generate payroll batch", "GENERATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "generate_payroll_batch",
      entityType: "payroll_batch",
      entityId: data.id,
      newData: {
        batch_number: data.batch_number,
        month_year: parsed.monthYear,
        employee_count: data.employee_count,
        total_net_pay_inr: data.total_net_pay_inr,
      },
    });

    revalidateHrPaths();
    return { ok: true, data: { id: data.id, batchNumber: data.batch_number } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Adjust draft incentives, overtime pay, TDS, or other deductions on an unposted payslip. */
export async function adjustDraftPayrollRunAction(
  input: z.input<typeof updatePayrollRunAdjustmentSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.payroll.manage", "hr:payroll_manage"]);
    const parsed = updatePayrollRunAdjustmentSchema.parse(input);
    const supabase = await createClient();

    const { data: run, error: fetchErr } = await supabase
      .from("payroll_runs")
      .select(
        "id, status, payroll_batch_id, employee_id, basic_inr, hra_inr, other_allowances_inr, reimbursements_inr, pf_deduction_inr, pt_deduction_inr, advance_deduction_inr"
      )
      .eq("id", parsed.runId)
      .single();

    if (fetchErr || !run) {
      throw new AppError("Payslip line not found or branch access denied", "NOT_FOUND", 404);
    }

    if (run.status !== "draft") {
      throw new AppError("Posted/paid payslips are immutable and cannot be edited", "IMMUTABLE", 400);
    }

    const allowancesInr = roundInr(
      Number(run.hra_inr ?? 0) +
        Number(run.other_allowances_inr ?? 0) +
        parsed.incentivesInr +
        parsed.overtimePayInr +
        Number(run.reimbursements_inr ?? 0)
    );
    const grossEarned = roundInr(Number(run.basic_inr) + allowancesInr);
    const rawDed = roundInr(
      Number(run.pf_deduction_inr ?? 0) +
        Number(run.pt_deduction_inr ?? 0) +
        Number(run.advance_deduction_inr ?? 0) +
        parsed.tdsDeductionInr +
        parsed.otherDeductionsInr
    );

    if (rawDed > grossEarned) {
      throw new AppError(
        "Total deductions cannot exceed gross earnings on a payslip",
        "DEDUCTIONS_EXCEED_GROSS",
        400
      );
    }

    const { error: updErr } = await supabase
      .from("payroll_runs")
      .update({
        incentives_inr: parsed.incentivesInr,
        overtime_pay_inr: parsed.overtimePayInr,
        allowances_inr: allowancesInr,
        tds_deduction_inr: parsed.tdsDeductionInr,
        other_deductions_inr: parsed.otherDeductionsInr,
        deductions_inr: rawDed,
      })
      .eq("id", run.id);

    if (updErr) {
      throw new AppError(updErr.message, "UPDATE_FAILED", 400);
    }

    if (run.payroll_batch_id) {
      const { data: siblings } = await supabase
        .from("payroll_runs")
        .select("basic_inr, allowances_inr, deductions_inr, net_pay_inr")
        .eq("payroll_batch_id", run.payroll_batch_id);

      const totals = (siblings ?? []).reduce(
        (acc, row) => ({
          gross: roundInr(acc.gross + Number(row.basic_inr) + Number(row.allowances_inr)),
          ded: roundInr(acc.ded + Number(row.deductions_inr)),
          net: roundInr(acc.net + Number(row.net_pay_inr)),
        }),
        { gross: 0, ded: 0, net: 0 }
      );

      await supabase
        .from("payroll_batches")
        .update({
          total_gross_inr: totals.gross,
          total_deductions_inr: totals.ded,
          total_net_pay_inr: totals.net,
        })
        .eq("id", run.payroll_batch_id);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "adjust_draft_payroll_run",
      entityType: "payroll_run",
      entityId: run.id,
      newData: {
        incentives_inr: parsed.incentivesInr,
        overtime_pay_inr: parsed.overtimePayInr,
        tds_deduction_inr: parsed.tdsDeductionInr,
        other_deductions_inr: parsed.otherDeductionsInr,
      },
    });

    revalidateHrPaths(run.employee_id);
    return { ok: true, data: { id: run.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Approve draft payroll batch & post exact Finance GL accrual journal entry. */
export async function approvePayrollBatchAction(
  input: z.input<typeof approvePayrollBatchSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.payroll.approve");
    const parsed = approvePayrollBatchSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("approve_payroll_batch_tx", {
      p_batch_id: parsed.batchId,
      p_accrual_date: parsed.accrualDate,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to approve payroll batch", "APPROVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "approve_payroll_batch",
      entityType: "payroll_batch",
      entityId: data.id,
      newData: {
        batch_number: data.batch_number,
        accrual_journal_entry_id: data.accrual_journal_entry_id,
        total_net_pay_inr: data.total_net_pay_inr,
      },
    });

    await dispatchBatchPayslipEmails(data.id, actor.id);
    revalidateHrPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Disburse an approved payroll batch from a bank/cash account with GL & bank reconciliation. */
export async function payPayrollBatchAction(
  input: z.input<typeof payPayrollBatchSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.payroll.approve");
    const parsed = payPayrollBatchSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("pay_payroll_batch_tx", {
      p_batch_id: parsed.batchId,
      p_bank_account_id: parsed.bankAccountId,
      p_paid_on: parsed.paidOn,
      p_payment_reference: parsed.paymentReference || null,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to disburse payroll batch", "PAY_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "pay_payroll_batch",
      entityType: "payroll_batch",
      entityId: data.id,
      newData: {
        batch_number: data.batch_number,
        payout_journal_entry_id: data.payout_journal_entry_id,
        bank_account_id: parsed.bankAccountId,
      },
    });

    await dispatchBatchPayslipEmails(data.id, actor.id);
    revalidateHrPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Reverse an unpaid approved payroll batch via Finance GL mirror reversal & restore advances. */
export async function reversePayrollBatchAction(
  input: z.input<typeof reversePayrollBatchSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.payroll.reverse");
    const parsed = reversePayrollBatchSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("reverse_payroll_batch_tx", {
      p_batch_id: parsed.batchId,
      p_reason: parsed.reason,
      p_reversal_date: parsed.reversalDate,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to reverse payroll batch", "REVERSE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "reverse_payroll_batch",
      entityType: "payroll_batch",
      entityId: data.id,
      newData: {
        batch_number: data.batch_number,
        reversal_journal_entry_id: data.reversal_journal_entry_id,
        reason: parsed.reason,
      },
    });

    revalidateHrPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}
