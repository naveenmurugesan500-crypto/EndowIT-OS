"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  createAccountSchema,
  createPeriodSchema,
  toggleAccountActiveSchema,
  updatePeriodStatusSchema,
} from "@/modules/finance/validations";

export async function createAccountAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; code: string }>> {
  try {
    const actor = await requirePermission("finance.accounts.manage");
    const parsed = createAccountSchema.parse(rawInput);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("chart_of_accounts")
      .insert({
        code: parsed.code,
        name: parsed.name,
        account_type: parsed.accountType,
        sub_type: parsed.subType,
        normal_balance: parsed.normalBalance,
        parent_id: parsed.parentId,
        description: parsed.description,
        is_group: parsed.isGroup,
        is_system: false,
        is_active: true,
        created_by: actor.id,
      })
      .select("id, code")
      .single();

    if (error) {
      throw new Error(error.message);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.account.create",
      entityType: "chart_of_accounts",
      entityId: data.id,
      newData: { code: parsed.code, name: parsed.name, accountType: parsed.accountType },
    });

    revalidatePath("/finance/accounts");
    revalidatePath("/finance/journals");
    return { ok: true, data };
  } catch (error) {
    return toActionError(error);
  }
}

export async function toggleAccountActiveAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("finance.accounts.manage");
    const parsed = toggleAccountActiveSchema.parse(rawInput);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("chart_of_accounts")
      .select("id, code, is_group")
      .eq("id", parsed.accountId)
      .single();

    if (fetchErr || !existing) {
      throw new Error("Account not found");
    }

    if (existing.is_group && !parsed.isActive) {
      throw new Error("Root group accounts cannot be deactivated");
    }

    const { error } = await supabase
      .from("chart_of_accounts")
      .update({ is_active: parsed.isActive })
      .eq("id", parsed.accountId);

    if (error) {
      throw new Error(error.message);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: parsed.isActive ? "finance.account.activate" : "finance.account.deactivate",
      entityType: "chart_of_accounts",
      entityId: parsed.accountId,
      newData: { code: existing.code, isActive: parsed.isActive },
    });

    revalidatePath("/finance/accounts");
    return { ok: true, data: { id: parsed.accountId } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function createFinancialPeriodAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("finance.periods.manage");
    const parsed = createPeriodSchema.parse(rawInput);
    if (parsed.endDate < parsed.startDate) {
      throw new Error("End date must be on or after the start date");
    }
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("financial_periods")
      .insert({
        code: parsed.code,
        name: parsed.name,
        start_date: parsed.startDate,
        end_date: parsed.endDate,
        status: "open",
        notes: parsed.notes,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error) {
      throw new Error(error.message);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.period.create",
      entityType: "financial_periods",
      entityId: data.id,
      newData: { code: parsed.code, startDate: parsed.startDate, endDate: parsed.endDate },
    });

    revalidatePath("/finance/periods");
    revalidatePath("/finance/gst");
    return { ok: true, data };
  } catch (error) {
    return toActionError(error);
  }
}

export async function updateFinancialPeriodStatusAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("finance.periods.manage");
    const parsed = updatePeriodStatusSchema.parse(rawInput);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("financial_periods")
      .select("id, code, status")
      .eq("id", parsed.periodId)
      .single();

    if (fetchErr || !existing) {
      throw new Error("Financial period not found");
    }

    if (existing.status === "locked") {
      throw new Error("Locked financial periods are permanently sealed and cannot be reopened");
    }

    const { error } = await supabase
      .from("financial_periods")
      .update({
        status: parsed.status,
        closed_by: parsed.status === "open" ? null : actor.id,
        closed_at: parsed.status === "open" ? null : new Date().toISOString(),
      })
      .eq("id", parsed.periodId);

    if (error) {
      throw new Error(error.message);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.period.status_change",
      entityType: "financial_periods",
      entityId: parsed.periodId,
      oldData: { status: existing.status },
      newData: { code: existing.code, status: parsed.status },
    });

    revalidatePath("/finance/periods");
    revalidatePath("/finance/gst");
    revalidatePath("/finance/journals");
    return { ok: true, data: { id: parsed.periodId } };
  } catch (error) {
    return toActionError(error);
  }
}
