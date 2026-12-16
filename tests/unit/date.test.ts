import { describe, expect, it } from "vitest";
import { formatISTDate, formatISTDateTime, getISTTodayISO } from "@/lib/utils/date";

describe("Asia/Kolkata date utilities", () => {
  it("formats UTC timestamps in Asia/Kolkata IST", () => {
    // 2026-12-15T18:45:00Z is 2026-12-16 00:15 AM IST
    const formatted = formatISTDateTime("2026-12-15T18:45:00Z");
    expect(formatted).toContain("16 Dec 2026");
    expect(formatted).toContain("IST");
  });

  it("keeps pure YYYY-MM-DD dates on the same calendar day in IST", () => {
    expect(formatISTDate("2026-12-15")).toBe("15 Dec 2026");
  });

  it("returns today's ISO date in IST", () => {
    expect(getISTTodayISO(new Date("2026-12-15T20:00:00Z"))).toBe("2026-12-16");
  });
});
