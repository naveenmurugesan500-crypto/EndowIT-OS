"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/utils/errors";
import { computeGSTSplit } from "@/modules/finance/utils";
import {
  approvePayExpenseSchema,
  createExpenseSchema,
  createVendorBillSchema,
  createVendorSchema,
  payVendorBillSchema,
} from "@/modules/finance/validations";

export async function createVendorAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; vendorCode: string }>> {
  try {
    const actor = await requirePermission("finance.payables.manage");
    const parsed = createVendorSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("vendors")
      .insert({
        branch_id: parsed.branchId,
        name: parsed.name,
        category: parsed.category,
        gstin: parsed.gstin,
        state_code: parsed.stateCode,
        state_name: parsed.stateName,
        email: parsed.email,
        phone: parsed.phone,
        address: parsed.address,
        is_active: true,
        created_by: actor.id,
      })
      .select("id, vendor_code")
      .single();

    if (error || !data) throw new Error(error?.message ?? "Failed to create vendor");

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.vendor.create",
      entityType: "vendors",
      entityId: data.id,
      newData: { vendorCode: data.vendor_code, name: parsed.name, gstin: parsed.gstin },
    });

    revalidatePath("/finance/payables");
    revalidatePath("/finance/expenses");
    return { ok: true, data: { id: data.id, vendorCode: data.vendor_code } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function createVendorBillAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; billNumber: string }>> {
  try {
    const actor = await requirePermission("finance.payables.manage");
    const parsed = createVendorBillSchema.parse(rawInput);
    if (parsed.dueDate < parsed.billDate) {
      throw new Error("Due date cannot be earlier than bill date");
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("record_vendor_bill_tx", {
      p_branch_id: parsed.branchId,
      p_vendor_id: parsed.vendorId,
      p_expense_account_id: parsed.expenseAccountId,
      p_bill_date: parsed.billDate,
      p_due_date: parsed.dueDate,
      p_subtotal_inr: parsed.subtotalInr,
      p_gst_type: parsed.gstType,
      p_tax_rate_pct: parsed.taxRatePct,
      p_vendor_invoice_ref: parsed.vendorInvoiceRef,
      p_notes: parsed.notes,
    });

    if (error || !data) throw new Error(error?.message ?? "Failed to record vendor bill");

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.vendor_bill.create",
      entityType: "vendor_bills",
      entityId: data.id,
      newData: {
        billNumber: data.bill_number,
        vendorId: parsed.vendorId,
        totalInr: data.total_inr,
      },
    });

    revalidatePath("/finance/payables");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/gst");
    revalidatePath("/finance/reports");
    revalidatePath("/finance");

    return { ok: true, data: { id: data.id, billNumber: data.bill_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function payVendorBillAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; paymentNumber: string }>> {
  try {
    const actor = await requirePermission("finance.payables.manage");
    const parsed = payVendorBillSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("pay_vendor_bill_tx", {
      p_vendor_bill_id: parsed.vendorBillId,
      p_bank_account_id: parsed.bankAccountId,
      p_amount_inr: parsed.amountInr,
      p_method: parsed.method,
      p_payment_date: parsed.paymentDate ?? null,
      p_reference_no: parsed.referenceNo,
      p_notes: parsed.notes,
    });

    if (error || !data) throw new Error(error?.message ?? "Failed to pay vendor bill");

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.vendor_payment.record",
      entityType: "vendor_payments",
      entityId: data.id,
      newData: {
        paymentNumber: data.payment_number,
        vendorBillId: parsed.vendorBillId,
        amountInr: data.amount_inr,
      },
    });

    revalidatePath("/finance/payables");
    revalidatePath("/finance/banking");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/reports");
    revalidatePath("/finance");

    return { ok: true, data: { id: data.id, paymentNumber: data.payment_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function createExpenseAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; expenseNumber: string }>> {
  try {
    const actor = await requirePermission("finance.expenses.manage");
    const parsed = createExpenseSchema.parse(rawInput);
    const supabase = await createClient();

    const tax = computeGSTSplit({
      amountInr: parsed.subtotalInr,
      taxRatePct: parsed.taxRatePct,
      taxMode: parsed.gstType === "exempt" ? "exempt" : "exclusive",
      gstType: parsed.gstType,
    });

    const { data, error } = await supabase
      .from("expenses")
      .insert({
        branch_id: parsed.branchId,
        expense_date: parsed.expenseDate,
        category: parsed.category,
        vendor_id: parsed.vendorId,
        vendor_name: parsed.vendorName,
        description: parsed.description,
        gst_type: parsed.gstType,
        tax_rate_pct: tax.effectiveRatePct,
        cgst_inr: tax.cgstInr,
        sgst_inr: tax.sgstInr,
        igst_inr: tax.igstInr,
        tax_inr: tax.taxInr,
        amount_inr: tax.totalInr,
        payment_method: parsed.paymentMethod,
        receipt_url: parsed.referenceNo,
        status: "pending",
        recorded_by: actor.id,
      })
      .select("id, expense_number")
      .single();

    if (error || !data) throw new Error(error?.message ?? "Failed to submit expense");

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.expense.submit",
      entityType: "expenses",
      entityId: data.id,
      newData: {
        expenseNumber: data.expense_number,
        vendorName: parsed.vendorName,
        amountInr: tax.totalInr,
        taxInr: tax.taxInr,
      },
    });

    revalidatePath("/finance/expenses");
    return {
      ok: true,
      data: { id: data.id, expenseNumber: data.expense_number ?? "EXP" },
    };
  } catch (error) {
    return toActionError(error);
  }
}

export async function approveAndPayExpenseAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; expenseNumber: string }>> {
  try {
    const actor = await requireAnyPermission([
      "finance.expenses.approve",
      "finance:approve",
    ]);
    const parsed = approvePayExpenseSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("approve_and_pay_expense_tx", {
      p_expense_id: parsed.expenseId,
      p_bank_account_id: parsed.bankAccountId,
      p_expense_account_id: parsed.expenseAccountId,
    });

    if (error || !data) throw new Error(error?.message ?? "Failed to approve & pay expense");

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.expense.approve_pay",
      entityType: "expenses",
      entityId: data.id,
      newData: {
        expenseNumber: data.expense_number,
        amountInr: data.amount_inr,
        bankAccountId: parsed.bankAccountId,
        expenseAccountId: parsed.expenseAccountId,
      },
    });

    revalidatePath("/finance/expenses");
    revalidatePath("/finance/banking");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/gst");
    revalidatePath("/finance/reports");
    revalidatePath("/finance");

    return { ok: true, data: { id: data.id, expenseNumber: data.expense_number ?? "EXP" } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function rejectExpenseAction(expenseId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "finance.expenses.approve",
      "finance:approve",
    ]);
    const supabase = await createClient();

    const { error } = await supabase
      .from("expenses")
      .update({ status: "rejected", approved_by: actor.id })
      .eq("id", expenseId)
      .eq("status", "pending");

    if (error) throw new Error(error.message);

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.expense.reject",
      entityType: "expenses",
      entityId: expenseId,
      newData: { status: "rejected" },
    });

    revalidatePath("/finance/expenses");
    return { ok: true, data: { id: expenseId } };
  } catch (error) {
    return toActionError(error);
  }
}
