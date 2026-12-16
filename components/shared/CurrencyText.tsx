"use client";

import { formatINR } from "@/lib/utils/currency";
import { cn } from "@/lib/utils/cn";
import { useUiPreferences } from "@/components/providers/UiPreferencesProvider";

interface CurrencyTextProps {
  value: number | string | null | undefined;
  decimals?: boolean | "auto";
  compact?: boolean;
  className?: string;
}

/**
 * Display a monetary figure formatted in Indian Rupees (`₹`) with tabular numerals
 * in the active sans-serif UI typography (never mismatched monospace).
 */
export function CurrencyText({ value, decimals, compact, className }: CurrencyTextProps) {
  const { hasProvider, prefs } = useUiPreferences();

  const resolvedDecimals: boolean | "auto" =
    decimals !== undefined
      ? decimals
      : hasProvider
        ? prefs.currencyDecimals === "whole"
          ? false
          : prefs.currencyDecimals === "auto"
            ? "auto"
            : true
        : true;

  const resolvedCompact =
    compact !== undefined ? compact : hasProvider ? prefs.compactCurrency : false;

  return (
    <span className={cn("inr-currency tabular-nums", className)}>
      {formatINR(value, { decimals: resolvedDecimals, compact: resolvedCompact })}
    </span>
  );
}
