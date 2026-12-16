"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/utils/errors";
import { validateJournalLinesBalanced } from "@/modules/finance/utils";
import {
  postJournalSchema,
  reverseJournalSchema,
} from "@/modules/finance/validations";

export async function postManualJournalAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; entryNumber: string }>> {
  try {
    const actor = await requirePermission("finance.journals.post");
    const parsed = postJournalSchema.parse(rawInput);

    const balanceCheck = validateJournalLinesBalanced(
      parsed.lines.map((l) => ({
        accountId: l.accountId,
        debitInr: l.debitInr,
        creditInr: l.creditInr,
      }))
    );

    if (!balanceCheck.valid) {
      throw new Error(balanceCheck.error ?? "Journal entry is unbalanced");
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("post_journal_entry_tx", {
      p_branch_id: parsed.branchId,
      p_entry_date: parsed.entryDate,
      p_description: parsed.description,
      p_source_type: parsed.sourceType,
      p_reference_no: parsed.referenceNo,
      p_lines: parsed.lines.map((l) => ({
        account_id: l.accountId,
        debit_inr: l.debitInr,
        credit_inr: l.creditInr,
        description: l.description ?? undefined,
        student_id: l.studentId ?? undefined,
        vendor_id: l.vendorId ?? undefined,
      })),
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to post journal entry");
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action:
        parsed.sourceType === "opening_balance"
          ? "finance.journal.post_opening_balance"
          : "finance.journal.post_manual",
      entityType: "journal_entries",
      entityId: data.id,
      newData: {
        entryNumber: data.entry_number,
        entryDate: parsed.entryDate,
        totalInr: balanceCheck.totalDebit,
        lineCount: parsed.lines.length,
      },
    });

    revalidatePath("/finance/journals");
    revalidatePath("/finance/ledger");
    revalidatePath("/finance/accounts");
    revalidatePath("/finance/reports");
    revalidatePath("/finance");

    return { ok: true, data: { id: data.id, entryNumber: data.entry_number } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function reverseJournalEntryAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; entryNumber: string }>> {
  try {
    const actor = await requirePermission("finance.journals.reverse");
    const parsed = reverseJournalSchema.parse(rawInput);

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("reverse_journal_entry_tx", {
      p_journal_entry_id: parsed.journalEntryId,
      p_reversal_date: parsed.reversalDate,
      p_reason: parsed.reason,
    });

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to post reversal journal entry");
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.journal.reverse",
      entityType: "journal_entries",
      entityId: data.id,
      newData: {
        reversalNumber: data.entry_number,
        originalJournalId: parsed.journalEntryId,
        reversalDate: parsed.reversalDate,
        reason: parsed.reason,
      },
    });

    revalidatePath("/finance/journals");
    revalidatePath("/finance/ledger");
    revalidatePath("/finance/accounts");
    revalidatePath("/finance/reports");
    revalidatePath("/finance");

    return { ok: true, data: { id: data.id, entryNumber: data.entry_number } };
  } catch (error) {
    return toActionError(error);
  }
}
