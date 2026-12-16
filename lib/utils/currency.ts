const inrWithDecimals = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWhole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export interface FormatINROptions {
  decimals?: boolean | "auto";
  compact?: boolean;
  fallback?: string;
}

/**
 * Format a numeric or numeric-string value as Indian Rupees (`₹1,25,000.00` / `₹1,25,000`).
 * Always uses the Indian numbering system (`en-IN`) and U+20B9 Rupee glyph (`₹`).
 */
export function formatINR(
  value: number | string | null | undefined,
  options?: FormatINROptions
): string {
  const defaultFallback = options?.decimals === false ? "₹0" : "₹0.00";
  if (value === null || value === undefined || value === "") {
    return options?.fallback ?? defaultFallback;
  }

  const numeric =
    typeof value === "number" ? value : Number(String(value).replace(/[₹,\s]/g, ""));
  if (!Number.isFinite(numeric)) {
    return options?.fallback ?? defaultFallback;
  }

  if (options?.compact) {
    return formatINRCompact(numeric);
  }

  if (options?.decimals === false) {
    return inrWhole.format(Math.round(numeric));
  }
  if (options?.decimals === "auto") {
    const rounded = Math.round((numeric + Number.EPSILON) * 100) / 100;
    return Number.isInteger(rounded) ? inrWhole.format(rounded) : inrWithDecimals.format(rounded);
  }
  return inrWithDecimals.format(numeric);
}

/** Format large INR figures concisely using Indian Crore / Lakh / Thousand units (`₹1.25L`, `₹2.40Cr`). */
export function formatINRCompact(value: number): string {
  if (!Number.isFinite(value)) return "₹0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)}Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)}L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${inrWhole.format(Math.round(abs))}`;
}

/**
 * Parse an INR-formatted string or number into a rounded 2-decimal number.
 */
export function parseINR(value: string | number): number {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Invalid currency number");
    return Math.round(value * 100) / 100;
  }

  const cleaned = value.replace(/[₹,\s]/g, "").trim();
  const parsed = Number(cleaned);
  if (!cleaned || !Number.isFinite(parsed)) {
    throw new Error(`Invalid INR amount: "${value}"`);
  }
  return Math.round(parsed * 100) / 100;
}
