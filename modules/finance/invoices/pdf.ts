import {
  createUnicodePdfDoc,
  drawText,
  formatPdfInr,
  PDF_COLORS,
} from "@/lib/utils/pdf-builder";
import type { OrganizationSettingsRow } from "@/modules/notifications/email";

export interface InvoicePdfLineItem {
  description: string;
  sac_code: string;
  quantity: number;
  unit_price_inr: number;
  discount_inr: number;
  taxable_inr: number;
  tax_rate_pct: number;
  tax_inr: number;
  line_total_inr: number;
}

export interface InvoicePdfInput {
  id: string;
  invoice_number: string;
  invoice_type: string;
  status: string;
  issue_date: string;
  due_date: string;
  branch_name: string;
  branch_gstin?: string | null;
  branch_address?: string | null;
  student_name: string;
  student_code: string;
  customer_email?: string | null;
  customer_phone?: string | null;
  place_of_supply_state: string | null;
  student_gstin: string | null;
  tax_mode: string;
  gst_type: string;
  subtotal_inr: number;
  discount_inr: number;
  cgst_inr: number;
  sgst_inr: number;
  igst_inr: number;
  tax_inr: number;
  total_inr: number;
  paid_inr: number;
  credited_inr: number;
  balance_inr: number;
  payment_terms: string | null;
  notes: string | null;
  items: InvoicePdfLineItem[];
}

/** Generate a Unicode A4 Tax Invoice PDF preserving native ₹ glyphs. */
export async function generateInvoicePDF(
  invoice: InvoicePdfInput,
  org: Pick<
    OrganizationSettingsRow,
    | "company_legal_name"
    | "company_address"
    | "company_gstin"
    | "company_pan"
    | "company_email"
    | "default_invoice_terms"
  >
): Promise<Uint8Array> {
  const ctx = await createUnicodePdfDoc();
  const W = 595;
  const H = 842;
  const M = 40;
  const contentW = W - M * 2;
  const page = ctx.doc.addPage([W, H]);

  // Header Banner
  page.drawRectangle({
    x: 0,
    y: H - 88,
    width: W,
    height: 88,
    color: PDF_COLORS.navyBanner,
  });
  drawText(page, ctx, org.company_legal_name, {
    x: M,
    y: H - 30,
    size: 15.5,
    bold: true,
    color: PDF_COLORS.white,
  });
  drawText(page, ctx, invoice.branch_address || org.company_address, {
    x: M,
    y: H - 46,
    size: 8.5,
    color: PDF_COLORS.lightMuted,
  });
  const taxMeta = [
    invoice.branch_gstin || org.company_gstin
      ? `GSTIN: ${invoice.branch_gstin || org.company_gstin}`
      : null,
    org.company_pan ? `PAN: ${org.company_pan}` : null,
    `Email: ${org.company_email}`,
  ]
    .filter(Boolean)
    .join("  |  ");
  drawText(page, ctx, taxMeta, { x: M, y: H - 60, size: 8, color: PDF_COLORS.lightMuted });

  drawText(page, ctx, "TAX INVOICE", {
    x: W - 175,
    y: H - 32,
    size: 15,
    bold: true,
    color: PDF_COLORS.white,
  });
  drawText(page, ctx, `Invoice #: ${invoice.invoice_number}`, {
    x: W - 175,
    y: H - 48,
    size: 9,
    bold: true,
    color: PDF_COLORS.lightMuted,
  });
  drawText(page, ctx, `Status: ${invoice.status.toUpperCase()}`, {
    x: W - 175,
    y: H - 62,
    size: 8.5,
    color: PDF_COLORS.lightMuted,
  });

  // Bill To & Invoice Metadata
  const metaTop = H - 108;
  page.drawRectangle({
    x: M,
    y: metaTop - 92,
    width: contentW,
    height: 92,
    color: PDF_COLORS.surfaceBg,
    borderColor: PDF_COLORS.border,
    borderWidth: 0.7,
  });

  drawText(page, ctx, "BILL TO:", { x: M + 10, y: metaTop - 16, size: 8, bold: true, color: PDF_COLORS.textMuted });
  drawText(page, ctx, `${invoice.student_name} (${invoice.student_code})`, {
    x: M + 10,
    y: metaTop - 32,
    size: 10,
    bold: true,
    color: PDF_COLORS.textDark,
  });
  drawText(
    page,
    ctx,
    [invoice.customer_phone, invoice.customer_email].filter(Boolean).join(" | ") ||
      "Academy Student",
    { x: M + 10, y: metaTop - 48, size: 8.5, color: PDF_COLORS.textDark }
  );
  drawText(
    page,
    ctx,
    `Place of Supply: ${invoice.place_of_supply_state ?? "Karnataka"}  |  GSTIN: ${invoice.student_gstin ?? "Unregistered"}`,
    { x: M + 10, y: metaTop - 64, size: 8, color: PDF_COLORS.textMuted }
  );

  const metaRight: [string, string][] = [
    ["Invoice Type", invoice.invoice_type.toUpperCase()],
    ["Issue Date", invoice.issue_date],
    ["Due Date", invoice.due_date],
    ["Tax Regime", `${invoice.tax_mode} / ${invoice.gst_type.replace("_", "-")}`],
  ];
  metaRight.forEach(([k, v], idx) => {
    const y = metaTop - 18 - idx * 18;
    drawText(page, ctx, `${k}:`, { x: W - 210, y, size: 8.5, bold: true, color: PDF_COLORS.textMuted });
    drawText(page, ctx, v, { x: W - 130, y, size: 8.5, color: PDF_COLORS.textDark });
  });

  // Line Items Table
  const tableTop = metaTop - 112;
  page.drawRectangle({ x: M, y: tableTop - 22, width: contentW, height: 22, color: PDF_COLORS.navyDark });
  drawText(page, ctx, "DESCRIPTION", { x: M + 8, y: tableTop - 15, size: 8, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "SAC", { x: M + 185, y: tableTop - 15, size: 8, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "QTY", { x: M + 228, y: tableTop - 15, size: 8, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "UNIT (₹)", { x: M + 260, y: tableTop - 15, size: 8, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "DISC (₹)", { x: M + 322, y: tableTop - 15, size: 8, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "GST", { x: M + 378, y: tableTop - 15, size: 8, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "TOTAL (₹)", { x: M + 440, y: tableTop - 15, size: 8, bold: true, color: PDF_COLORS.white });

  const itemsToRender = invoice.items.slice(0, 12);
  let yCursor = tableTop - 40;
  itemsToRender.forEach((item, idx) => {
    if (idx % 2 === 1) {
      page.drawRectangle({ x: M, y: yCursor - 5, width: contentW, height: 20, color: PDF_COLORS.zebraRow });
    }
    drawText(page, ctx, item.description.slice(0, 32), { x: M + 8, y: yCursor, size: 8.5 });
    drawText(page, ctx, item.sac_code || "999293", { x: M + 185, y: yCursor, size: 8, color: PDF_COLORS.textMuted });
    drawText(page, ctx, String(item.quantity), { x: M + 230, y: yCursor, size: 8 });
    drawText(page, ctx, item.unit_price_inr.toFixed(2), { x: M + 260, y: yCursor, size: 8 });
    drawText(page, ctx, item.discount_inr.toFixed(2), { x: M + 322, y: yCursor, size: 8, color: PDF_COLORS.textMuted });
    drawText(page, ctx, `${item.tax_inr.toFixed(2)} (${item.tax_rate_pct}%)`, { x: M + 378, y: yCursor, size: 7.5, color: PDF_COLORS.textMuted });
    drawText(page, ctx, formatPdfInr(item.line_total_inr), { x: M + 440, y: yCursor, size: 8, bold: true });
    yCursor -= 22;
  });

  // Totals Summary Box
  const sumTop = Math.min(yCursor - 14, 340);
  const sumX = W - M - 245;
  page.drawRectangle({
    x: sumX,
    y: sumTop - 160,
    width: 245,
    height: 160,
    color: PDF_COLORS.surfaceBg,
    borderColor: PDF_COLORS.border,
    borderWidth: 0.7,
  });

  const summaryRows: [string, string, boolean?][] = [
    ["Taxable Subtotal", formatPdfInr(invoice.subtotal_inr)],
    ["Total Discount", formatPdfInr(invoice.discount_inr)],
    ["CGST", formatPdfInr(invoice.cgst_inr)],
    ["SGST", formatPdfInr(invoice.sgst_inr)],
    ["IGST", formatPdfInr(invoice.igst_inr)],
    ["Invoice Total", formatPdfInr(invoice.total_inr), true],
    ["Amount Paid", formatPdfInr(invoice.paid_inr)],
    ["Credit Notes", formatPdfInr(invoice.credited_inr)],
    ["Balance Due", formatPdfInr(invoice.balance_inr), true],
  ];

  summaryRows.forEach(([label, val, bold], idx) => {
    const ry = sumTop - 16 - idx * 16;
    drawText(page, ctx, label, {
      x: sumX + 10,
      y: ry,
      size: bold ? 9 : 8.5,
      bold: Boolean(bold),
      color: bold ? PDF_COLORS.navyBanner : PDF_COLORS.textMuted,
    });
    drawText(page, ctx, val, {
      x: sumX + 135,
      y: ry,
      size: bold ? 9 : 8.5,
      bold: Boolean(bold),
      color: PDF_COLORS.textDark,
    });
  });

  // Payment Terms & Notes
  const termsText = invoice.payment_terms || org.default_invoice_terms;
  drawText(page, ctx, "PAYMENT TERMS & NOTES", { x: M, y: sumTop - 14, size: 8.5, bold: true, color: PDF_COLORS.textMuted });
  drawText(page, ctx, termsText.slice(0, 56), { x: M, y: sumTop - 30, size: 8 });
  if (termsText.length > 56) {
    drawText(page, ctx, termsText.slice(56, 112), { x: M, y: sumTop - 42, size: 8 });
  }
  if (invoice.notes) {
    drawText(page, ctx, `Notes: ${invoice.notes.slice(0, 52)}`, { x: M, y: sumTop - 62, size: 8, color: PDF_COLORS.textMuted });
  }

  drawText(
    page,
    ctx,
    `Generated by EndowIT OS Finance ERP (${invoice.branch_name}) · Currency: INR (₹) · Timezone: Asia/Kolkata`,
    { x: M, y: 58, size: 7.5, color: PDF_COLORS.textMuted }
  );

  return await ctx.doc.save();
}
