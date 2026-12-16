import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { generateCSV, generateXLSX } from "@/lib/utils/export";
import { parseCsvRecords } from "@/lib/utils/import-parser";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import { sanitizePostgrestSearch } from "@/lib/utils/search";

describe("Verification: Phone normalization & search sanitization", () => {
  it("normalizes all 4 Indian variants identically and separates distinct numbers", () => {
    const variants = [
      "+91 98765 43210",
      "9876543210",
      "91 9876543210",
      "09876543210",
    ];
    const normalized = variants.map((v) => normalizeIndianPhone(v));
    expect(new Set(normalized)).toEqual(new Set(["+919876543210"]));

    expect(normalizeIndianPhone("9876543211")).toBe("+919876543211");
    expect(normalizeIndianPhone("8765432109")).toBe("+918765432109");
    expect(normalizeIndianPhone("123456")).toBeNull();
  });

  it("strips PostgREST filter syntax metacharacters from search strings", () => {
    expect(sanitizePostgrestSearch("Nair, Karthik (test)%_*")).toBe("Nair Karthik test");
    expect(sanitizePostgrestSearch("foo,id.eq.1")).toBe("foo id.eq.1");
  });
});

describe("Verification: Large CSV and XLSX import/export roundtrip", () => {
  it("handles 500-row CSV export and import parsing cleanly including empty cells", async () => {
    const rows = Array.from({ length: 500 }, (_, idx) => ({
      full_name: `Candidate ${idx + 1}`,
      phone: `98765${String(10000 + idx)}`,
      email: idx % 2 === 0 ? `candidate${idx + 1}@example.com` : "",
      city: idx % 3 === 0 ? "Bengaluru" : "",
      source: "manual",
    }));

    const csv = generateCSV(
      [
        { key: "full_name", header: "full_name" },
        { key: "phone", header: "phone" },
        { key: "email", header: "email" },
        { key: "city", header: "city" },
        { key: "source", header: "source" },
      ],
      rows
    );

    const parsedCsv = parseCsvRecords(csv);
    expect(parsedCsv).toHaveLength(500);
    expect(parsedCsv[1]?.email).toBe("");
    expect(normalizeIndianPhone(String(parsedCsv[499]?.phone))).toBe("+919876510499");

    const xlsxBytes = await generateXLSX(
      "Leads",
      [
        { key: "full_name", header: "full_name" },
        { key: "phone", header: "phone" },
      ],
      rows
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBytes.buffer as ArrayBuffer);
    const sheet = wb.getWorksheet("Leads");
    expect(sheet?.rowCount).toBe(501); // 1 header + 500 data rows
  });
});
