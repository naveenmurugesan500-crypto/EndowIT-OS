import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getEffectiveUiPreferences } from "@/lib/customization/queries";

export default async function RootPage() {
  const user = await getCurrentUser();
  if (user) {
    const prefs = await getEffectiveUiPreferences();
    redirect(prefs.effective.defaultDashboard || "/dashboard");
  }
  redirect("/login");
}
