"use client";

import { formatISTDate, formatISTDateTime } from "@/lib/utils/date";
import { useUiPreferences } from "@/components/providers/UiPreferencesProvider";

interface DateTimeTextProps {
  value: Date | string | null | undefined;
  mode?: "date" | "datetime";
  className?: string;
}

/** Display a date or timestamp formatted strictly in Asia/Kolkata (IST) respecting user date preference. */
export function DateTimeText({ value, mode = "date", className }: DateTimeTextProps) {
  const { hasProvider, prefs } = useUiPreferences();
  const dateStyle = hasProvider ? prefs.dateFormat : "dd_mmm_yyyy";
  const formatted =
    mode === "datetime"
      ? formatISTDateTime(value)
      : formatISTDate(value, "—", dateStyle);
  return <span className={className}>{formatted}</span>;
}
