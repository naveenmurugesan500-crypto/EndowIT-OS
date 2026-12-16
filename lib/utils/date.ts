export const IST_TIMEZONE = "Asia/Kolkata" as const;

const istDateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const istDateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const istISODateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  // Treat pure YYYY-MM-DD calendar dates as midnight IST so UTC conversion never shifts the day
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00+05:30`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const istNumericDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export type DateFormatPreference = "dd_mmm_yyyy" | "dd_mm_yyyy" | "yyyy_mm_dd";

/** Format a date or timestamp in Asia/Kolkata (`15 Dec 2026`, `15/12/2026`, or `2026-12-15`). */
export function formatISTDate(
  value: Date | string | null | undefined,
  fallback = "—",
  style: DateFormatPreference = "dd_mmm_yyyy"
): string {
  const date = toValidDate(value);
  if (!date) return fallback;
  if (style === "dd_mm_yyyy") return istNumericDateFormatter.format(date);
  if (style === "yyyy_mm_dd") return istISODateFormatter.format(date);
  return istDateFormatter.format(date);
}

/** Format a timestamp in Asia/Kolkata with time and IST suffix. */
export function formatISTDateTime(value: Date | string | null | undefined, fallback = "—"): string {
  const date = toValidDate(value);
  if (!date) return fallback;
  return `${istDateTimeFormatter.format(date)} IST`;
}

/** Return today's calendar date (`YYYY-MM-DD`) in Asia/Kolkata. */
export function getISTTodayISO(now: Date = new Date()): string {
  return istISODateFormatter.format(now);
}

/** Convert an HTML `datetime-local` string (`YYYY-MM-DDTHH:mm`) interpreted in IST (+05:30) to UTC ISO. */
export function parseISTDateTimeInputToUTC(localValue: string): string {
  const trimmed = localValue.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
    const parsed = new Date(`${withSeconds}+05:30`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  const fallback = new Date(trimmed);
  if (Number.isNaN(fallback.getTime())) {
    throw new Error(`Invalid IST date/time: "${localValue}"`);
  }
  return fallback.toISOString();
}

/** Return UTC ISO boundaries [startUtc, endUtc] for today's Asia/Kolkata calendar date. */
export function getISTTodayUtcRange(now: Date = new Date()): { startUtc: string; endUtc: string } {
  const todayIst = getISTTodayISO(now);
  return {
    startUtc: new Date(`${todayIst}T00:00:00+05:30`).toISOString(),
    endUtc: new Date(`${todayIst}T23:59:59.999+05:30`).toISOString(),
  };
}
