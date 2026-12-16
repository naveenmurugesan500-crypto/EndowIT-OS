import { describe, expect, it } from "vitest";
import { generateCSV, generateXLSX, sanitizeCellValue } from "@/lib/utils/export";

describe("CSV and Excel export utilities", () => {
  it("neutralizes spreadsheet formula injection prefixes", () => {
    expect(sanitizeCellValue("=CMD()")).toBe("'=CMD()");
    expect(sanitizeCellValue("+1234")).toBe("'+1234");
    expect(sanitizeCellValue("-100")).toBe("'-100");
    expect(sanitizeCellValue("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(sanitizeCellValue("Normal Text")).toBe("Normal Text");
  });

  it("builds UTF-8 BOM CSV with escaped commas and quotes", () => {
    const csv = generateCSV(
      [
        { key: "name", header: "Student Name" },
        { key: "fee", header: "Fee (INR)" },
      ],
      [{ name: 'Sharma, "Rohan"', fee: "₹45,000.00" }]
    );

    expect(csv.startsWith("\uFEFFStudent Name,Fee (INR)")).toBe(true);
    expect(csv).toContain('"Sharma, ""Rohan"""');
    expect(csv).toContain('"₹45,000.00"');
  });

  it("builds a valid XLSX binary buffer", async () => {
    const buffer = await generateXLSX(
      "Leads/Report",
      [
        { key: "name", header: "Name" },
        { key: "amount", header: "Amount" },
      ],
      [{ name: "Asha Patel", amount: 30000 }]
    );

    expect(buffer).toBeInstanceOf(Uint8Array);
    expect(buffer.byteLength).toBeGreaterThan(100);
    // XLSX files are ZIP archives starting with PK
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
  });
});
