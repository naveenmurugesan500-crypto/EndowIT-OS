import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  DEFAULT_UI_PREFERENCES,
  mergeUiPreferences,
  partialUiPreferencesSchema,
  type PartialUiPreferences,
  type UiPreferences,
} from "@/lib/customization/types";

export const getEffectiveUiPreferences = cache(async (): Promise<{
  effective: UiPreferences;
  orgDefaults: UiPreferences;
  userOverrides: PartialUiPreferences;
}> => {
  const [user, supabase] = await Promise.all([getCurrentUser(), createClient()]);

  const [{ data: orgRow }, userRowRes] = await Promise.all([
    supabase
      .from("organization_settings")
      .select("ui_defaults")
      .eq("singleton_key", "default")
      .maybeSingle(),
    user
      ? supabase
          .from("user_ui_preferences")
          .select("preferences")
          .eq("user_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const parsedOrg = partialUiPreferencesSchema.safeParse(orgRow?.ui_defaults ?? {});
  const orgDefaults = mergeUiPreferences(
    DEFAULT_UI_PREFERENCES,
    parsedOrg.success ? parsedOrg.data : {}
  );

  const parsedUser = partialUiPreferencesSchema.safeParse(userRowRes.data?.preferences ?? {});
  const userOverrides: PartialUiPreferences = parsedUser.success ? parsedUser.data : {};

  return {
    effective: mergeUiPreferences(orgDefaults, userOverrides),
    orgDefaults,
    userOverrides,
  };
});
