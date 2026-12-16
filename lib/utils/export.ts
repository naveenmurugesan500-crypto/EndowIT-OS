import ExcelJS from "exceljs";
import {
  createUnicodePdfDoc,
  drawText,
  PDF_COLORS,
} from "@/lib/utils/pdf-builder";

export interface ExportColumn<T extends Record<string, unknown>> {
  key: keyof T & string;
  header: string;
  width?: number;
  formatter?: (value: unknown, row: T) => string | number;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/** Sanitize cell values to prevent spreadsheet formula injection and ensure clean text. */
export function sanitizeCellValue(value: unknown): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? value : "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const str = String(value);
  return FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
}

function escapeCsvField(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Generate a UTF-8 BOM CSV string safe for Excel (including `₹` symbols). */
export function generateCSV<T extends Record<string, unknown>>(
  columns: ExportColumn<T>[],
  rows: T[]
): string {
  const headerLine = columns.map((col) => escapeCsvField(sanitizeCellValue(col.header))).join(",");
  const dataLines = rows.map((row) =>
    columns
      .map((col) => {
        const raw = row[col.key];
        const formatted = col.formatter ? col.formatter(raw, row) : raw;
        return escapeCsvField(sanitizeCellValue(formatted));
      })
      .join(",")
  );
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
}

/** Generate an Excel `.xlsx` buffer with styled header and frozen top row. */
export async function generateXLSX<T extends Record<string, unknown>>(
  sheetName: string,
  columns: ExportColumn<T>[],
  rows: T[]
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "EndowIT OS";
  workbook.created = new Date();

  const safeSheetName = sheetName.slice(0, 31).replace(/[\\/*?:[\]]/g, "_");
  const sheet = workbook.addWorksheet(safeSheetName, {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width ?? Math.max(col.header.length + 4, 16),
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1E293B" },
  };

  for (const row of rows) {
    const record: Record<string, string | number> = {};
    for (const col of columns) {
      const raw = row[col.key];
      const formatted = col.formatter ? col.formatter(raw, row) : raw;
      record[col.key] = sanitizeCellValue(formatted);
    }
    sheet.addRow(record);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export interface ReportExportMetadata {
  title: string;
  filtersSummary: string;
  generatedAtIST: string;
}

/** Generate a CSV string with report title, filter metadata, and generation timestamp. */
export function generateReportCSV<T extends Record<string, unknown>>(
  meta: ReportExportMetadata,
  columns: ExportColumn<T>[],
  rows: T[]
): string {
  const metaLines = [
    escapeCsvField(sanitizeCellValue(`EndowIT OS Report: ${meta.title}`)),
    escapeCsvField(sanitizeCellValue(`Filters: ${meta.filtersSummary}`)),
    escapeCsvField(sanitizeCellValue(`Generated (IST): ${meta.generatedAtIST}`)),
    "",
  ];
  const baseCsv = generateCSV(columns, rows).replace(/^\uFEFF/, "");
  return `\uFEFF${[...metaLines, baseCsv].join("\r\n")}`;
}

/** Generate an XLSX report workbook with branded metadata banner and styled table. */
export async function generateReportXLSX<T extends Record<string, unknown>>(
  meta: ReportExportMetadata,
  sheetName: string,
  columns: ExportColumn<T>[],
  rows: T[]
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "EndowIT OS";
  workbook.created = new Date();

  const safeSheetName = sheetName.slice(0, 31).replace(/[\\/*?:[\]]/g, "_");
  const sheet = workbook.addWorksheet(safeSheetName, {
    views: [{ state: "frozen", ySplit: 5 }],
  });

  sheet.getCell("A1").value = sanitizeCellValue(`EndowIT OS — ${meta.title}`);
  sheet.getCell("A1").font = { bold: true, size: 13, color: { argb: "FF1E3A8A" } };
  sheet.getCell("A2").value = sanitizeCellValue(`Selected Filters: ${meta.filtersSummary}`);
  sheet.getCell("A2").font = { size: 10, color: { argb: "FF475569" } };
  sheet.getCell("A3").value = sanitizeCellValue(`Generated (IST): ${meta.generatedAtIST}`);
  sheet.getCell("A3").font = { size: 10, color: { argb: "FF475569" } };

  const headerRow = sheet.getRow(5);
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = sanitizeCellValue(col.header);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
    sheet.getColumn(idx + 1).width = col.width ?? Math.max(col.header.length + 4, 16);
  });

  rows.forEach((row, rIdx) => {
    const excelRow = sheet.getRow(6 + rIdx);
    columns.forEach((col, cIdx) => {
      const raw = row[col.key];
      const formatted = col.formatter ? col.formatter(raw, row) : raw;
      excelRow.getCell(cIdx + 1).value = sanitizeCellValue(formatted);
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

/**
 * Generate a multi-page A4 Landscape Unicode PDF cleanly embedding Noto Sans
 * so Indian Rupee (`₹`) glyphs render natively alongside tabular report rows.
 */
export async function generateReportPDF<T extends Record<string, unknown>>(
  meta: ReportExportMetadata,
  columns: ExportColumn<T>[],
  rows: T[]
): Promise<Uint8Array> {
  const ctx = await createUnicodePdfDoc();
  const pageWidth = 842; // A4 Landscape
  const pageHeight = 595;
  const marginX = 36;
  const maxWidth = pageWidth - marginX * 2;
  const colWidth = Math.max(48, Math.floor(maxWidth / Math.max(columns.length, 1)));
  const rowsPerPage = 24;
  const totalPages = Math.max(1, Math.ceil(rows.length / rowsPerPage));

  for (let p = 0; p < totalPages; p++) {
    const slice = rows.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
    const page = ctx.doc.addPage([pageWidth, pageHeight]);

    // Navy Header Banner
    page.drawRectangle({
      x: 0,
      y: pageHeight - 54,
      width: pageWidth,
      height: 54,
      color: PDF_COLORS.navyDark,
    });
    drawText(page, ctx, `EndowIT OS - ${meta.title}`, {
      x: marginX,
      y: pageHeight - 26,
      size: 13.5,
      bold: true,
      color: PDF_COLORS.white,
    });
    drawText(
      page,
      ctx,
      `Filters: ${meta.filtersSummary}  |  Generated: ${meta.generatedAtIST}  |  Page ${p + 1}/${totalPages}`,
      {
        x: marginX,
        y: pageHeight - 42,
        size: 8,
        color: PDF_COLORS.lightMuted,
      }
    );

    // Table Header
    const headerY = pageHeight - 78;
    page.drawRectangle({
      x: marginX,
      y: headerY - 6,
      width: maxWidth,
      height: 18,
      color: PDF_COLORS.headerRowBg,
    });
    columns.forEach((col, idx) => {
      const x = marginX + idx * colWidth + 4;
      const charCap = Math.max(6, Math.floor((colWidth - 8) / 5.2));
      drawText(page, ctx, String(col.header).slice(0, charCap), {
        x,
        y: headerY,
        size: 8,
        bold: true,
        color: PDF_COLORS.textDark,
      });
    });

    if (slice.length === 0) {
      drawText(page, ctx, "No matching records found for selected filters.", {
        x: marginX + 4,
        y: headerY - 28,
        size: 9,
        color: PDF_COLORS.textMuted,
      });
    } else {
      slice.forEach((row, rIdx) => {
        const y = headerY - 24 - rIdx * 18;
        if (rIdx % 2 === 1) {
          page.drawRectangle({
            x: marginX,
            y: y - 5,
            width: maxWidth,
            height: 16,
            color: PDF_COLORS.zebraRow,
          });
        }
        columns.forEach((col, cIdx) => {
          const x = marginX + cIdx * colWidth + 4;
          const raw = row[col.key];
          const val = sanitizeCellValue(col.formatter ? col.formatter(raw, row) : raw);
          const charCap = Math.max(6, Math.floor((colWidth - 8) / 4.6));
          drawText(page, ctx, String(val).slice(0, charCap), {
            x,
            y,
            size: 7.5,
            color: PDF_COLORS.textDark,
          });
        });
      });
    }
  }

  return await ctx.doc.save();
}
