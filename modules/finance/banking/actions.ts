"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  createBankAccountSchema,
  reconcileBankTxSchema,
  transferBankCashSchema,
} from "@/modules/finance/validations";

export async function createBankAccountAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("finance.banking.manage");
    const parsed = createBankAccountSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("bank_cash_accounts")
      .insert({
        branch_id: parsed.branchId,
        gl_account_id: parsed.glAccountId,
        name: parsed.name,
        account_kind: parsed.accountKind,
        bank_name: parsed.bankName,
        account_number_masked: parsed.accountNumberMasked,
        ifsc_code: parsed.ifscCode,
        opening_balance_inr: 0,
        current_balance_inr: 0,
        is_active: true,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) throw new Error(error?.message ?? "Failed to add bank/cash account");

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.banking.create_account",
      entityType: "bank_cash_accounts",
      entityId: data.id,
      newData: { name: parsed.name, accountKind: parsed.accountKind },
    });

    revalidatePath("/finance/banking");
    revalidatePath("/finance/payments");
    revalidatePath("/finance");
    return { ok: true, data };
  } catch (error) {
    return toActionError(error);
  }
}

export async function transferBankCashAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; entryNumber: string }>> {
  try {
    const actor = await requirePermission("finance.banking.manage");
    const parsed = transferBankCashSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("transfer_bank_cash_tx", {
      p_from_account_id: parsed.fromAccountId,
      p_to_account_id: parsed.toAccountId,
      p_amount_inr: parsed.amountInr,
      p_transfer_date: parsed.transferDate,
      p_reference_no: parsed.referenceNo,
      p_notes: parsed.notes,
    });

    if (error || !data) throw new Error(error?.message ?? "Failed to post contra transfer");

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.banking.contra_transfer",
      entityType: "journal_entries",
      entityId: data.id,
      newData: {
        entryNumber: data.entry_number,
        fromAccountId: parsed.fromAccountId,
        toAccountId: parsed.toAccountId,
        amountInr: parsed.amountInr,
      },
    });

    revalidatePath("/finance/banking");
    revalidatePath("/finance/journals");
    revalidatePath("/finance/ledger");
    revalidatePath("/finance/reports");
    revalidatePath("/finance");
    return { ok: true, data: { id: data.id, entryNumber: data.entry_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function reconcileBankTransactionAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "finance.banking.reconcile",
      "finance.banking.manage",
    ]);
    const parsed = reconcileBankTxSchema.parse(rawInput);
    const supabase = await createClient();

    const { error } = await supabase
      .from("bank_transactions")
      .update({
        is_reconciled: parsed.isReconciled,
        statement_date: parsed.isReconciled ? parsed.statementDate : null,
        reconciled_by: parsed.isReconciled ? actor.id : null,
        reconciled_at: parsed.isReconciled ? new Date().toISOString() : null,
      })
      .eq("id", parsed.transactionId);

    if (error) throw new Error(error.message);

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: parsed.isReconciled
        ? "finance.banking.reconcile_tx"
        : "finance.banking.unreconcile_tx",
      entityType: "bank_transactions",
      entityId: parsed.transactionId,
      newData: { isReconciled: parsed.isReconciled, statementDate: parsed.statementDate },
    });

    revalidatePath("/finance/banking");
    revalidatePath("/finance");
    return { ok: true, data: { id: parsed.transactionId } };
  } catch (error) {
    return toActionError(error);
  }
}
