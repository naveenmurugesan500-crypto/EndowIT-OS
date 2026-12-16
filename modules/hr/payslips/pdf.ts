import {
  createUnicodePdfDoc,
  drawText,
  formatPdfInr,
  PDF_COLORS,
} from "@/lib/utils/pdf-builder";
import type { OrganizationSettingsRow } from "@/modules/notifications/email";

export interface PayslipPdfInput {
  id: string;
  payslip_number: string;
  batch_number: string | null;
  month_year: string;
  status: string;
  paid_on: string | null;
  payment_reference: string | null;
  employee_code: string;
  employee_name: string;
  department: string;
  designation: string;
  branch_name: string | null;
  pan_masked: string | null;
  bank_name: string | null;
  bank_account_last4: string | null;
  ifsc_code: string | null;
  uan_number: string | null;
  working_days: number;
  paid_days: number;
  lop_days: number;
  basic_inr: number;
  hra_inr: number;
  other_allowances_inr: number;
  incentives_inr: number;
  overtime_pay_inr: number;
  reimbursements_inr: number;
  allowances_inr: number;
  lop_deduction_inr: number;
  pf_deduction_inr: number;
  pt_deduction_inr: number;
  tds_deduction_inr: number;
  advance_deduction_inr: number;
  other_deductions_inr: number;
  deductions_inr: number;
  net_pay_inr: number;
}

/** Generate a Unicode A4 Portrait PDF payslip with native ₹ glyph support. */
export async function generatePayslipPDF(
  payslip: PayslipPdfInput,
  org: Pick<
    OrganizationSettingsRow,
    "company_legal_name" | "company_address" | "company_gstin" | "company_pan" | "company_email"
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
    y: H - 86,
    width: W,
    height: 86,
    color: PDF_COLORS.navyBanner,
  });
  drawText(page, ctx, org.company_legal_name, {
    x: M,
    y: H - 30,
    size: 16,
    bold: true,
    color: PDF_COLORS.white,
  });
  drawText(page, ctx, org.company_address, {
    x: M,
    y: H - 46,
    size: 8.5,
    color: PDF_COLORS.lightMuted,
  });
  const regLine = [
    org.company_pan ? `PAN: ${org.company_pan}` : null,
    org.company_gstin ? `GSTIN: ${org.company_gstin}` : null,
    `Email: ${org.company_email}`,
  ]
    .filter(Boolean)
    .join("  |  ");
  drawText(page, ctx, regLine, {
    x: M,
    y: H - 60,
    size: 8,
    color: PDF_COLORS.lightMuted,
  });
  drawText(page, ctx, "SALARY PAYSLIP", {
    x: W - 185,
    y: H - 32,
    size: 14,
    bold: true,
    color: PDF_COLORS.white,
  });
  drawText(page, ctx, `Period: ${payslip.month_year} (${payslip.status.toUpperCase()})`, {
    x: W - 185,
    y: H - 48,
    size: 9,
    color: PDF_COLORS.lightMuted,
  });
  drawText(page, ctx, `Slip #: ${payslip.payslip_number}`, {
    x: W - 185,
    y: H - 62,
    size: 8.5,
    color: PDF_COLORS.lightMuted,
  });

  // Employee Details Box
  const empBoxTop = H - 106;
  page.drawRectangle({
    x: M,
    y: empBoxTop - 102,
    width: contentW,
    height: 102,
    color: PDF_COLORS.surfaceBg,
    borderColor: PDF_COLORS.border,
    borderWidth: 0.7,
  });

  const leftPairs: [string, string][] = [
    ["Employee Name", `${payslip.employee_name} (${payslip.employee_code})`],
    ["Department / Role", `${payslip.department} / ${payslip.designation}`],
    ["Branch", payslip.branch_name ?? "Main Campus"],
    ["PAN / UAN", `${payslip.pan_masked ?? "—"} / ${payslip.uan_number ?? "—"}`],
  ];
  const rightPairs: [string, string][] = [
    [
      "Bank Account",
      `${payslip.bank_name ?? "Bank"} ${payslip.bank_account_last4 ? `XXXX${payslip.bank_account_last4}` : "—"}`,
    ],
    ["IFSC Code", payslip.ifsc_code ?? "—"],
    [
      "Paid / Working Days",
      `${payslip.paid_days} / ${payslip.working_days} days (LOP: ${payslip.lop_days}d)`,
    ],
    [
      "Payment Date / Ref",
      `${payslip.paid_on ?? "Accrued"} ${payslip.payment_reference ? `/ ${payslip.payment_reference}` : ""}`,
    ],
  ];

  leftPairs.forEach(([k, v], i) => {
    const y = empBoxTop - 20 - i * 21;
    drawText(page, ctx, `${k}:`, { x: M + 10, y, size: 8.5, bold: true, color: PDF_COLORS.textMuted });
    drawText(page, ctx, v, { x: M + 104, y, size: 8.5, color: PDF_COLORS.textDark });
  });
  rightPairs.forEach(([k, v], i) => {
    const y = empBoxTop - 20 - i * 21;
    drawText(page, ctx, `${k}:`, { x: M + 272, y, size: 8.5, bold: true, color: PDF_COLORS.textMuted });
    drawText(page, ctx, v, { x: M + 372, y, size: 8.5, color: PDF_COLORS.textDark });
  });

  // Two-column Earnings & Deductions Table
  const tableTop = empBoxTop - 126;
  const colW = (contentW - 12) / 2;
  const rightX = M + colW + 12;

  page.drawRectangle({ x: M, y: tableTop - 22, width: colW, height: 22, color: PDF_COLORS.navyDark });
  page.drawRectangle({ x: rightX, y: tableTop - 22, width: colW, height: 22, color: PDF_COLORS.navyDark });

  drawText(page, ctx, "EARNINGS", { x: M + 10, y: tableTop - 15, size: 9, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "AMOUNT (₹)", { x: M + colW - 68, y: tableTop - 15, size: 8.5, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "DEDUCTIONS", { x: rightX + 10, y: tableTop - 15, size: 9, bold: true, color: PDF_COLORS.white });
  drawText(page, ctx, "AMOUNT (₹)", { x: rightX + colW - 68, y: tableTop - 15, size: 8.5, bold: true, color: PDF_COLORS.white });

  const earnings: [string, number][] = [
    ["Basic Pay", payslip.basic_inr],
    ["House Rent Allowance (HRA)", payslip.hra_inr],
    ["Conveyance & Allowances", payslip.other_allowances_inr],
    ["Incentives & Bonus", payslip.incentives_inr],
    ["Overtime Pay", payslip.overtime_pay_inr],
    ["Approved Reimbursements", payslip.reimbursements_inr],
  ];
  const deductions: [string, number][] = [
    ["Provident Fund (Employee)", payslip.pf_deduction_inr],
    ["Professional Tax (PT)", payslip.pt_deduction_inr],
    ["TDS (Income Tax)", payslip.tds_deduction_inr],
    ["Salary Advance Recovery", payslip.advance_deduction_inr],
    ["Other Deductions", payslip.other_deductions_inr],
    ["LOP Proration (Ref)", payslip.lop_deduction_inr],
  ];

  const rowCount = Math.max(earnings.length, deductions.length);
  for (let i = 0; i < rowCount; i++) {
    const y = tableTop - 40 - i * 20;
    if (i % 2 === 1) {
      page.drawRectangle({ x: M, y: y - 5, width: colW, height: 18, color: PDF_COLORS.zebraRow });
      page.drawRectangle({ x: rightX, y: y - 5, width: colW, height: 18, color: PDF_COLORS.zebraRow });
    }
    const e = earnings[i];
    if (e) {
      drawText(page, ctx, e[0], { x: M + 10, y, size: 8.5, color: PDF_COLORS.textDark });
      drawText(page, ctx, formatPdfInr(e[1]), { x: M + colW - 82, y, size: 8.5, color: PDF_COLORS.textDark });
    }
    const d = deductions[i];
    if (d) {
      drawText(page, ctx, d[0], { x: rightX + 10, y, size: 8.5, color: PDF_COLORS.textDark });
      drawText(page, ctx, formatPdfInr(d[1]), { x: rightX + colW - 82, y, size: 8.5, color: PDF_COLORS.textDark });
    }
  }

  const totalY = tableTop - 40 - rowCount * 20 - 8;
  const grossTotal = Number(payslip.basic_inr) + Number(payslip.allowances_inr);
  page.drawRectangle({ x: M, y: totalY - 6, width: colW, height: 22, color: PDF_COLORS.headerRowBg });
  page.drawRectangle({ x: rightX, y: totalY - 6, width: colW, height: 22, color: PDF_COLORS.headerRowBg });
  drawText(page, ctx, "Gross Earnings", { x: M + 10, y: totalY + 1, size: 9, bold: true });
  drawText(page, ctx, formatPdfInr(grossTotal), { x: M + colW - 82, y: totalY + 1, size: 9, bold: true });
  drawText(page, ctx, "Total Deductions", { x: rightX + 10, y: totalY + 1, size: 9, bold: true });
  drawText(page, ctx, formatPdfInr(payslip.deductions_inr), { x: rightX + colW - 82, y: totalY + 1, size: 9, bold: true });

  // Net Take-Home Pay Banner
  const netY = totalY - 52;
  page.drawRectangle({
    x: M,
    y: netY,
    width: contentW,
    height: 38,
    color: PDF_COLORS.emeraldBg,
    borderColor: PDF_COLORS.emeraldBorder,
    borderWidth: 1,
  });
  drawText(page, ctx, "NET SALARY PAYABLE (TAKE-HOME)", {
    x: M + 14,
    y: netY + 15,
    size: 10.5,
    bold: true,
    color: PDF_COLORS.emeraldText,
  });
  drawText(page, ctx, formatPdfInr(payslip.net_pay_inr), {
    x: W - 185,
    y: netY + 14,
    size: 13,
    bold: true,
    color: PDF_COLORS.emeraldText,
  });

  drawText(
    page,
    ctx,
    "This is a computer-generated payslip from EndowIT OS Payroll ERP and does not require a physical signature.",
    { x: M, y: 72, size: 8, color: PDF_COLORS.textMuted }
  );
  drawText(
    page,
    ctx,
    `Confidential document for ${payslip.employee_name}. Timezone: Asia/Kolkata | Batch: ${payslip.batch_number ?? "Single Run"}`,
    { x: M, y: 58, size: 7.5, color: PDF_COLORS.textMuted }
  );

  return await ctx.doc.save();
}
