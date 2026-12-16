"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { toActionError, type ActionResult } from "@/lib/utils/errors";
import { updateBranchGstSchema } from "@/modules/finance/validations";

export async function updateBranchGstAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("finance.gst.manage");
    const parsed = updateBranchGstSchema.parse(rawInput);
    const supabase = await createClient();

    const { error } = await supabase
      .from("branches")
      .update({
        gstin: parsed.gstin,
        state_code: parsed.stateCode,
        state_name: parsed.stateName,
        default_sac_code: parsed.defaultSacCode,
      })
      .eq("id", parsed.branchId);

    if (error) throw new Error(error.message);

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: "finance.gst.update_branch_config",
      entityType: "branches",
      entityId: parsed.branchId,
      newData: {
        gstin: parsed.gstin,
        stateCode: parsed.stateCode,
        stateName: parsed.stateName,
        defaultSacCode: parsed.defaultSacCode,
      },
    });

    revalidatePath("/finance/gst");
    revalidatePath("/finance/invoices");
    return { ok: true, data: { id: parsed.branchId } };
  } catch (error) {
    return toActionError(error);
  }
}
