import { describe, expect, it } from "vitest";
import { formatINR, formatINRCompact, parseINR } from "@/lib/utils/currency";
import { formatPdfInr } from "@/lib/utils/pdf-builder";

describe("INR currency utilities", () => {
  it("formats numbers in Indian numbering system with ₹ symbol", () => {
    expect(formatINR(125000)).toBe("₹1,25,000.00");
    expect(formatINR(125000, { decimals: false })).toBe("₹1,25,000");
    expect(formatINR(125000, { decimals: "auto" })).toBe("₹1,25,000");
    expect(formatINR(125000.5, { decimals: "auto" })).toBe("₹1,25,000.50");
    expect(formatINR("45999.5")).toBe("₹45,999.50");
  });

  it("formats compact Indian Lakhs and Crores accurately", () => {
    expect(formatINRCompact(125000)).toBe("₹1.25L");
    expect(formatINRCompact(25000000)).toBe("₹2.50Cr");
    expect(formatINRCompact(45000)).toBe("₹45.0K");
    expect(formatPdfInr(125000)).toBe("₹1,25,000.00");
  });

  it("handles null, undefined, and invalid values gracefully", () => {
    expect(formatINR(null)).toBe("₹0.00");
    expect(formatINR(undefined, { fallback: "—" })).toBe("—");
    expect(formatINR("invalid")).toBe("₹0.00");
  });

  it("parses INR strings to rounded numbers", () => {
    expect(parseINR("₹1,25,000.50")).toBe(125000.5);
    expect(parseINR("45000")).toBe(45000);
    expect(() => parseINR("abc")).toThrow();
  });
});
