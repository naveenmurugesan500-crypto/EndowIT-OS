import fs from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFPage, rgb, type PDFFont, type RGB } from "pdf-lib";
import { formatINR } from "@/lib/utils/currency";

let cachedRegularFont: Uint8Array | null = null;
let cachedBoldFont: Uint8Array | null = null;

function loadNotoFontBytes(): { regular: Uint8Array; bold: Uint8Array } {
  if (!cachedRegularFont) {
    const regPath = path.join(process.cwd(), "lib/fonts/noto-sans-latin-400-normal.woff");
    cachedRegularFont = Uint8Array.from(fs.readFileSync(regPath));
  }
  if (!cachedBoldFont) {
    const boldPath = path.join(process.cwd(), "lib/fonts/noto-sans-latin-700-normal.woff");
    cachedBoldFont = Uint8Array.from(fs.readFileSync(boldPath));
  }
  return { regular: cachedRegularFont, bold: cachedBoldFont };
}

/** Format an INR figure for generated PDFs preserving the genuine ₹ glyph (`U+20B9`). */
export function formatPdfInr(amount: number, decimals = true): string {
  return formatINR(Number.isFinite(amount) ? amount : 0, { decimals });
}

/** Keep printable Latin + Indian Rupee (₹) + typographic dashes while stripping unsupported control glyphs. */
export function sanitizePdfText(input: string): string {
  return input
    .replace(/[\r\n\t]+/g, " ")
    .replace(/₹/g, "\u20B9")
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2022\u20B9]/g, " ")
    .trim();
}

export interface PdfFontContext {
  doc: PDFDocument;
  regularFont: PDFFont;
  boldFont: PDFFont;
}

export async function createUnicodePdfDoc(): Promise<PdfFontContext> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const { regular, bold } = loadNotoFontBytes();
  const regularFont = await doc.embedFont(regular, { subset: true });
  const boldFont = await doc.embedFont(bold, { subset: true });
  return { doc, regularFont, boldFont };
}

export function drawText(
  page: PDFPage,
  ctx: PdfFontContext,
  text: string,
  opts: {
    x: number;
    y: number;
    size?: number;
    bold?: boolean;
    color?: RGB;
  }
) {
  const safe = sanitizePdfText(text);
  if (!safe) return;
  page.drawText(safe, {
    x: opts.x,
    y: opts.y,
    size: opts.size ?? 9,
    font: opts.bold ? ctx.boldFont : ctx.regularFont,
    color: opts.color ?? rgb(0.08, 0.11, 0.17),
  });
}

export const PDF_COLORS = {
  navyBanner: rgb(0.094, 0.169, 0.408),
  navyDark: rgb(0.118, 0.227, 0.541),
  white: rgb(1, 1, 1),
  lightMuted: rgb(0.85, 0.9, 0.98),
  surfaceBg: rgb(0.965, 0.973, 0.988),
  zebraRow: rgb(0.976, 0.98, 0.988),
  headerRowBg: rgb(0.945, 0.961, 0.976),
  border: rgb(0.82, 0.85, 0.9),
  textDark: rgb(0.08, 0.11, 0.17),
  textMuted: rgb(0.35, 0.4, 0.48),
  emeraldBg: rgb(0.91, 0.98, 0.94),
  emeraldBorder: rgb(0.1, 0.55, 0.35),
  emeraldText: rgb(0.06, 0.38, 0.24),
};
