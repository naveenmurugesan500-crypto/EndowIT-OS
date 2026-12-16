"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission, requireAuth } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  DEFAULT_UI_PREFERENCES,
  partialUiPreferencesSchema,
  uiPreferencesSchema,
  type PartialUiPreferences,
  type UiPreferences,
} from "@/lib/customization/types";

/** Save the signed-in user's personal UI & dashboard customization overrides. */
export async function saveUserUiPreferencesAction(
  input: PartialUiPreferences
): Promise<ActionResult<{ saved: boolean }>> {
  try {
    const actor = await requireAuth();
    const parsedPatch = partialUiPreferencesSchema.parse(input);
    const supabase = await createClient();

    const { data: existing } = await supabase
      .from("user_ui_preferences")
      .select("preferences")
      .eq("user_id", actor.id)
      .maybeSingle();

    const mergedUser = {
      ...((existing?.preferences as Record<string, unknown> | null) ?? {}),
      ...parsedPatch,
    };

    const { error } = await supabase.from("user_ui_preferences").upsert(
      {
        user_id: actor.id,
        preferences: mergedUser,
      },
      { onConflict: "user_id" }
    );

    if (error) {
      throw new AppError(error.message, "PREFERENCES_SAVE_FAILED", 400);
    }

    revalidatePath("/", "layout");
    return { ok: true, data: { saved: true } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Clear personal overrides so the user inherits organization-wide defaults cleanly. */
export async function resetUserUiPreferencesAction(): Promise<ActionResult<{ reset: boolean }>> {
  try {
    const actor = await requireAuth();
    const supabase = await createClient();

    const { error } = await supabase
      .from("user_ui_preferences")
      .upsert({ user_id: actor.id, preferences: {} }, { onConflict: "user_id" });

    if (error) {
      throw new AppError(error.message, "PREFERENCES_RESET_FAILED", 400);
    }

    revalidatePath("/", "layout");
    return { ok: true, data: { reset: true } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Admin-only: save organization-wide global appearance & formatting defaults. */
export async function saveOrganizationUiDefaultsAction(
  input: UiPreferences
): Promise<ActionResult<{ saved: boolean }>> {
  try {
    const actor = await requireAnyPermission([
      "settings.appearance.manage",
      "settings.general.manage",
      "settings:manage_roles",
    ]);
    const parsed = uiPreferencesSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase
      .from("organization_settings")
      .upsert(
        {
          singleton_key: "default",
          ui_defaults: parsed,
          updated_by: actor.id,
        },
        { onConflict: "singleton_key" }
      );

    if (error) {
      throw new AppError(error.message, "ORG_PREFS_SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "settings",
      action: "update_organization_appearance",
      entityType: "organization_settings",
      newData: parsed as unknown as Record<string, unknown>,
    });

    revalidatePath("/", "layout");
    revalidatePath("/settings/appearance");
    return { ok: true, data: { saved: true } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Admin-only: reset organization-wide global defaults back to factory EndowIT OS defaults. */
export async function resetOrganizationUiDefaultsAction(): Promise<ActionResult<{ reset: boolean }>> {
  try {
    const actor = await requireAnyPermission([
      "settings.appearance.manage",
      "settings.general.manage",
      "settings:manage_roles",
    ]);
    const supabase = await createClient();

    const { error } = await supabase
      .from("organization_settings")
      .upsert(
        {
          singleton_key: "default",
          ui_defaults: DEFAULT_UI_PREFERENCES,
          updated_by: actor.id,
        },
        { onConflict: "singleton_key" }
      );

    if (error) {
      throw new AppError(error.message, "ORG_PREFS_RESET_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "settings",
      action: "reset_organization_appearance",
      entityType: "organization_settings",
    });

    revalidatePath("/", "layout");
    revalidatePath("/settings/appearance");
    return { ok: true, data: { reset: true } };
  } catch (error) {
    return toActionError(error);
  }
}
