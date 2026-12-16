import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { ROLE_PERMISSION_MATRIX } from "@/lib/permissions/matrix";
import {
  generateReportCSV,
  generateReportPDF,
  generateReportXLSX,
} from "@/lib/utils/export";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";
import { ANALYTICS_REPORT_CATALOG } from "@/modules/analytics/report-catalog";

describe("Analytics Part 2 Reports & Multi-Format Export Generators", () => {
  const meta = {
    title: "Profit & Loss Statement (GL)",
    filtersSummary: "Period: 2026-12-01 to 2026-12-16 (IST)",
    generatedAtIST: "16 Dec 2026, 04:00 PM IST",
  };

  const columns = [
    { key: "account_code" as const, header: "Account Code", width: 14 },
    { key: "account_name" as const, header: "Account Name", width: 30 },
    { key: "net_fmt" as const, header: "Net Amount (INR)", width: 18 },
  ];

  const sampleRows = [
    { account_code: "4100", account_name: "Course Tuition Revenue", net_fmt: "₹1,25,000.00" },
    { account_code: "5300", account_name: "Campus Rent & Facility", net_fmt: "₹35,000.00" },
    { account_code: "=SUM(A1)", account_name: "Formula Injection Test", net_fmt: "₹0.00" },
  ];

  it("generates CSV reports with header metadata, IST timestamp, UTF-8 BOM and formula neutralization", () => {
    const csv = generateReportCSV(meta, columns, sampleRows);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("EndowIT OS Report: Profit & Loss Statement (GL)");
    expect(csv).toContain("Filters: Period: 2026-12-01 to 2026-12-16 (IST)");
    expect(csv).toContain("Generated (IST): 16 Dec 2026, 04:00 PM IST");
    expect(csv).toContain("₹1,25,000.00");
    // Formula injection neutralized with leading apostrophe
    expect(csv).toContain("'=SUM(A1)");
  });

  it("generates readable Excel (.xlsx) workbooks with metadata rows and styled table headers", async () => {
    const bytes = await generateReportXLSX(meta, "ProfitLoss", columns, sampleRows);
    // Valid XLSX ZIP magic header 'PK'
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes) as unknown as Parameters<typeof wb.xlsx.load>[0]);
    const sheet = wb.getWorksheet("ProfitLoss");
    expect(sheet).toBeDefined();
    expect(String(sheet?.getCell("A1").value)).toContain("Profit & Loss Statement (GL)");
    expect(String(sheet?.getCell("A2").value)).toContain("2026-12-01 to 2026-12-16");
    expect(String(sheet?.getCell("A5").value)).toBe("Account Code");
    expect(String(sheet?.getCell("C6").value)).toBe("₹1,25,000.00");
  });

  it("generates valid multi-page Unicode PDF cleanly preserving Indian Rupee (₹) glyphs", async () => {
    const manyRows = Array.from({ length: 30 }, (_, i) => ({
      account_code: `41${String(i).padStart(2, "0")}`,
      account_name: `Tuition Line Item ${i + 1}`,
      net_fmt: `₹${(i + 1) * 1000}.00`,
    }));

    const pdfBytes = await generateReportPDF(meta, columns, manyRows);
    const pdfText = Buffer.from(pdfBytes).toString("latin1");

    expect(pdfText.startsWith("%PDF-1.")).toBe(true);
    expect(pdfText.trimEnd().endsWith("%%EOF")).toBe(true);

    const parsedDoc = await PDFDocument.load(pdfBytes);
    expect(parsedDoc.getPageCount()).toBe(2);
    const objDump = parsedDoc.context
      .enumerateIndirectObjects()
      .map(([, v]) => v.toString())
      .join(" ");
    expect(objDump).toContain("NotoSans");
  });

  it("handles empty datasets cleanly in PDF generation", async () => {
    const emptyBytes = await generateReportPDF(meta, columns, []);
    const emptyPdf = Buffer.from(emptyBytes).toString("latin1");
    expect(emptyPdf.startsWith("%PDF-1.")).toBe(true);
    const parsedDoc = await PDFDocument.load(emptyBytes);
    expect(parsedDoc.getPageCount()).toBe(1);
  });
});

describe("Analytics Part 2 Catalog Security & Navigation Visibility", () => {
  it("contains all 13 required report keys with strict granular domain permissions", () => {
    expect(ANALYTICS_REPORT_CATALOG).toHaveLength(13);
    const keys = ANALYTICS_REPORT_CATALOG.map((r) => r.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "lead_performance",
        "counselor_performance",
        "admissions",
        "student_enrollment",
        "attendance",
        "revenue",
        "expenses",
        "profit_loss",
        "fee_collection",
        "marketing_campaigns",
        "hr_attendance",
        "payroll_summary",
        "asset_register",
      ])
    );

    const payrollRep = ANALYTICS_REPORT_CATALOG.find((r) => r.key === "payroll_summary");
    expect(payrollRep?.requiredPermissionsAny).toEqual(["hr.payroll.view", "hr:payroll_read"]);
  });

  it("gates tab visibility accurately per role permissions", () => {
    const counselorTabs = getAnalyticsTabsAccess({
      roleSlug: "counselor",
      isActive: true,
      permissions: new Set(ROLE_PERMISSION_MATRIX.counselor),
    });
    expect(counselorTabs.crm).toBe(true);
    expect(counselorTabs.marketing).toBe(true);
    expect(counselorTabs.finance).toBe(false);
    expect(counselorTabs.hr).toBe(false);
    expect(counselorTabs.assets).toBe(false);
    expect(counselorTabs.reports).toBe(false);
    expect(counselorTabs.management).toBe(false);

    const accountantTabs = getAnalyticsTabsAccess({
      roleSlug: "accountant",
      isActive: true,
      permissions: new Set(ROLE_PERMISSION_MATRIX.accountant),
    });
    expect(accountantTabs.finance).toBe(true);
    expect(accountantTabs.hr).toBe(true);
    expect(accountantTabs.reports).toBe(true);
    expect(accountantTabs.management).toBe(true);
  });
});
