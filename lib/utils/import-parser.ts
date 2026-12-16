import ExcelJS from "exceljs";

/** Parse an RFC-4180 CSV string into row objects keyed by header name. */
export function parseCsvRecords(csvText: string): Array<Record<string, unknown>> {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      currentRow.push(currentField.trim());
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.length > 0));
  if (nonEmpty.length < 2) return [];

  const headers = nonEmpty[0].map((h) => h.trim());
  return nonEmpty.slice(1).map((cells) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      if (header) {
        obj[header] = cells[idx] ?? "";
      }
    });
    return obj;
  });
}

/** Parse a `.csv` or `.xlsx` File in the browser into header-keyed row objects. */
export async function parseSpreadsheetFile(file: File): Promise<Array<Record<string, unknown>>> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".csv")) {
    const text = await file.text();
    return parseCsvRecords(text);
  }

  if (lower.endsWith(".xlsx")) {
    const buffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return [];

    const headers: string[] = [];
    const results: Array<Record<string, unknown>> = [];

    worksheet.eachRow((row, rowNumber) => {
      const values = row.values as Array<unknown>;
      if (rowNumber === 1) {
        for (let i = 1; i < values.length; i++) {
          headers[i] = String(values[i] ?? "").trim();
        }
        return;
      }

      const obj: Record<string, unknown> = {};
      let hasData = false;
      for (let i = 1; i < headers.length; i++) {
        const key = headers[i];
        if (!key) continue;
        const cellVal = values[i];
        const normalizedVal =
          cellVal && typeof cellVal === "object" && "text" in cellVal
            ? String((cellVal as { text?: unknown }).text ?? "")
            : String(cellVal ?? "");
        if (normalizedVal.trim().length > 0) hasData = true;
        obj[key] = normalizedVal.trim();
      }
      if (hasData) results.push(obj);
    });

    return results;
  }

  throw new Error("Unsupported file format. Please upload a .csv or .xlsx file.");
}
