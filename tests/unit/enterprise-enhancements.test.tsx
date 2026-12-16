import * as React from "react";
import { PDFDocument } from "pdf-lib";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/roles",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { signOut: vi.fn() } }),
}));

import {
  decryptSensitiveValue,
  encryptSensitiveValue,
  maskAadhaarDisplay,
  maskApiSecret,
  maskEmailAddress,
  normalizeAadhaarNumber,
  normalizeIndianIfsc,
} from "@/lib/security/pii-crypto";
import { employeeCreateSchema } from "@/modules/hr/validations";
import { generatePayslipPDF } from "@/modules/hr/payslips/pdf";
import { generateInvoicePDF } from "@/modules/finance/invoices/pdf";
import { computeGSTSplit } from "@/modules/finance/utils";
import { PERMISSIONS, ROLE_PERMISSION_MATRIX } from "@/lib/permissions/matrix";
import { AppShell } from "@/components/shared/AppShell";
import { DEFAULT_UI_PREFERENCES, mergeUiPreferences } from "@/lib/customization/types";

describe("Enterprise Enhancements — Security, PDFs, RBAC & Sidebar", () => {
  it("encrypts and decrypts Aadhaar & bank accounts with AES-256-GCM and rejects tampering", () => {
    const aadhaar = "987654321012";
    const cipher1 = encryptSensitiveValue(aadhaar);
    const cipher2 = encryptSensitiveValue(aadhaar);

    expect(cipher1.startsWith("v1:")).toBe(true);
    // Random 96-bit IV guarantees distinct ciphertexts
    expect(cipher1).not.toBe(cipher2);
    expect(cipher1).not.toContain(aadhaar);
    expect(decryptSensitiveValue(cipher1)).toBe(aadhaar);
    expect(decryptSensitiveValue(cipher2)).toBe(aadhaar);

    // Tampered auth tag or ciphertext throws
    const tampered = `${cipher1.slice(0, -2)}ff`;
    expect(() => decryptSensitiveValue(tampered)).toThrow();
  });

  it("normalizes and masks Aadhaar, IFSC, personal emails, and API secrets", () => {
    expect(normalizeAadhaarNumber("9876 5432 1012")).toBe("987654321012");
    expect(normalizeAadhaarNumber("9876-5432-1012")).toBe("987654321012");
    expect(normalizeAadhaarNumber("12345")).toBeNull();

    expect(maskAadhaarDisplay("987654321012")).toBe("XXXX-XXXX-1012");
    expect(maskAadhaarDisplay("1012")).toBe("XXXX-XXXX-1012");
    expect(maskEmailAddress("ananya.sharma@gmail.com")).toBe("an***@gmail.com");

    expect(normalizeIndianIfsc("hdfc0001234")).toBe("HDFC0001234");
    expect(normalizeIndianIfsc("INVALID123")).toBeNull();
    expect(maskApiSecret("re_live_1234567890abcd")).toBe("re_••••••abcd");
  });

  it("validates Employee KYC, IFSC, Aadhaar, and personal email via Zod", () => {
    const base = {
      branchId: "00000000-0000-4000-8000-000000000001",
      departmentId: "00000000-0000-4000-8000-000000000002",
      designationId: "00000000-0000-4000-8000-000000000003",
      shiftId: "00000000-0000-4000-8000-000000000004",
      fullName: "Ravi Kumar",
      phone: "9876543210",
      joiningDate: "2026-12-01",
      personalEmail: "ravi.personal@gmail.com",
      aadhaarNumber: "4321 8765 1098",
      bankAccountNumber: "50100123456789",
      bankName: "HDFC Bank",
      ifscCode: "HDFC0000123",
    };

    expect(employeeCreateSchema.safeParse(base).success).toBe(true);
    expect(
      employeeCreateSchema.safeParse({ ...base, aadhaarNumber: "12345" }).success
    ).toBe(false);
    expect(
      employeeCreateSchema.safeParse({ ...base, ifscCode: "BADIFSC" }).success
    ).toBe(false);
    expect(
      employeeCreateSchema.safeParse({ ...base, personalEmail: "not-an-email" }).success
    ).toBe(false);
  });

  it("generates a valid Unicode PDF Payslip containing Noto Sans for native ₹ glyphs", async () => {
    const pdfBytes = await generatePayslipPDF(
      {
        id: "run-1",
        payslip_number: "SLIP-202612-001",
        batch_number: "PAY-202612-001",
        month_year: "2026-12",
        status: "paid",
        paid_on: "2026-12-31",
        payment_reference: "UTR998877",
        employee_code: "EMP-001",
        employee_name: "Ananya Iyer",
        department: "academics",
        designation: "Senior Trainer",
        branch_name: "Bengaluru Main",
        pan_masked: "XXXXXX234F",
        bank_name: "HDFC Bank",
        bank_account_last4: "6789",
        ifsc_code: "HDFC0001234",
        uan_number: "101234567890",
        working_days: 31,
        paid_days: 30,
        lop_days: 1,
        basic_inr: 30000,
        hra_inr: 12000,
        other_allowances_inr: 8000,
        incentives_inr: 2000,
        overtime_pay_inr: 0,
        reimbursements_inr: 1500,
        allowances_inr: 23500,
        lop_deduction_inr: 1612.9,
        pf_deduction_inr: 1800,
        pt_deduction_inr: 200,
        tds_deduction_inr: 1000,
        advance_deduction_inr: 0,
        other_deductions_inr: 0,
        deductions_inr: 3000,
        net_pay_inr: 50500,
      },
      {
        company_legal_name: "EndowIT Academy Pvt. Ltd.",
        company_address: "Indiranagar, Bengaluru",
        company_gstin: "29ABCDE1234F1Z5",
        company_pan: "ABCDE1234F",
        company_email: "accounts@endowit.in",
      }
    );

    const text = Buffer.from(pdfBytes).toString("latin1");
    expect(text.startsWith("%PDF-1.")).toBe(true);
    expect(text.trim().endsWith("%%EOF")).toBe(true);
    const doc = await PDFDocument.load(pdfBytes);
    expect(doc.getPageCount()).toBe(1);
    const objDump = doc.context
      .enumerateIndirectObjects()
      .map(([, v]) => v.toString())
      .join(" ");
    expect(objDump).toContain("NotoSans");
  });

  it("generates a valid Unicode Tax Invoice PDF with GST split and Noto Sans", async () => {
    const gst = computeGSTSplit({
      amountInr: 11800,
      taxRatePct: 18,
      taxMode: "inclusive",
      gstType: "intra_state",
    });
    expect(gst.subtotalInr).toBe(10000);
    expect(gst.cgstInr).toBe(900);
    expect(gst.sgstInr).toBe(900);

    const pdfBytes = await generateInvoicePDF(
      {
        id: "inv-1",
        invoice_number: "INV-2026-0042",
        invoice_type: "admission",
        status: "partial",
        issue_date: "2026-12-16",
        due_date: "2026-12-23",
        branch_name: "Bengaluru Main",
        branch_gstin: "29ABCDE1234F1Z5",
        branch_address: "100 Feet Rd, Bengaluru",
        student_name: "Karthik Nair",
        student_code: "STU-102",
        customer_email: "karthik@example.com",
        customer_phone: "9876500112",
        place_of_supply_state: "Karnataka",
        student_gstin: null,
        tax_mode: "inclusive",
        gst_type: "intra_state",
        subtotal_inr: 10000,
        discount_inr: 500,
        cgst_inr: 900,
        sgst_inr: 900,
        igst_inr: 0,
        tax_inr: 1800,
        total_inr: 11800,
        paid_inr: 5000,
        credited_inr: 0,
        balance_inr: 6800,
        payment_terms: "Net 7 days via UPI or NEFT",
        notes: "Batch FSWD-04",
        items: [
          {
            description: "Full Stack Admission Fee",
            sac_code: "999293",
            quantity: 1,
            unit_price_inr: 12300,
            discount_inr: 500,
            taxable_inr: 10000,
            tax_rate_pct: 18,
            tax_inr: 1800,
            line_total_inr: 11800,
          },
        ],
      },
      {
        company_legal_name: "EndowIT Academy Pvt. Ltd.",
        company_address: "Bengaluru, Karnataka",
        company_gstin: "29ABCDE1234F1Z5",
        company_pan: "ABCDE1234F",
        company_email: "billing@endowit.in",
        default_invoice_terms: "Payable on receipt",
      }
    );

    const text = Buffer.from(pdfBytes).toString("latin1");
    expect(text.startsWith("%PDF-1.")).toBe(true);
    expect(text.trim().endsWith("%%EOF")).toBe(true);
    const doc = await PDFDocument.load(pdfBytes);
    expect(doc.getPageCount()).toBe(1);
    const objDump = doc.context
      .enumerateIndirectObjects()
      .map(([, v]) => v.toString())
      .join(" ");
    expect(objDump).toContain("NotoSans");
  });

  it("keeps granular Settings & Invoice permissions aligned across RBAC definitions", () => {
    expect(PERMISSIONS).toContain("settings.general.manage");
    expect(PERMISSIONS).toContain("settings.integrations.view");
    expect(PERMISSIONS).toContain("settings.developer.view");
    expect(PERMISSIONS).toContain("settings.notifications.manage");
    expect(PERMISSIONS).toContain("finance.invoices.email");

    expect(ROLE_PERMISSION_MATRIX.super_admin).toContain("settings:manage_roles");
    expect(ROLE_PERMISSION_MATRIX.admin).not.toContain("settings:manage_roles");
    expect(ROLE_PERMISSION_MATRIX.accountant).toContain("finance.invoices.email");
    expect(ROLE_PERMISSION_MATRIX.viewer).not.toContain("settings.developer.view");
  });

  it("renders category-wise expandable sidebar moving Integrations & Developer Tools under Settings", () => {
    render(
      <AppShell
        user={{
          fullName: "Super Admin",
          email: "admin@endowit.in",
          roleName: "Super Admin",
          roleSlug: "super_admin",
          permissions: [...PERMISSIONS],
        }}
      >
        <div>Body Content</div>
      </AppShell>
    );

    const sidebar = within(screen.getByLabelText("Primary sidebar"));

    // Settings category starts expanded on /settings/roles route
    expect(sidebar.getByText("Roles & Permissions")).toBeTruthy();
    expect(sidebar.getByText("Integrations")).toBeTruthy();
    expect(sidebar.getByText("Developer Tools")).toBeTruthy();

    // Marketing category starts collapsed and expands on click without Integrations Hub in Marketing
    const marketingToggle = sidebar.getByTestId("sidebar-category-marketing");
    expect(marketingToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(marketingToggle);
    expect(marketingToggle.getAttribute("aria-expanded")).toBe("true");
    expect(sidebar.getByText("Ad Campaigns")).toBeTruthy();
    expect(sidebar.queryByText("Integrations Hub")).toBeNull();
    expect(sidebar.queryByText("Placements")).toBeNull();

    // Repeated sidebar collapse and expand cycle works reliably
    const aside = screen.getByLabelText("Primary sidebar");
    expect(aside.getAttribute("data-collapsed")).toBe("false");
    fireEvent.click(screen.getByTestId("sidebar-collapse-btn"));
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    fireEvent.click(screen.getByTestId("sidebar-expand-btn"));
    expect(aside.getAttribute("data-collapsed")).toBe("false");
    fireEvent.click(screen.getByTestId("sidebar-collapse-btn"));
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    fireEvent.click(screen.getByTestId("sidebar-expand-btn"));
    expect(aside.getAttribute("data-collapsed")).toBe("false");
  });

  it("merges organization defaults and user UI customization overrides safely", () => {
    const org = mergeUiPreferences(DEFAULT_UI_PREFERENCES, {
      theme: "light",
      accentColor: "navy",
      currencyDecimals: "whole",
    });
    const effective = mergeUiPreferences(org, { theme: "dark", fontSize: "lg" });

    expect(effective.accentColor).toBe("navy");
    expect(effective.currencyDecimals).toBe("whole");
    expect(effective.theme).toBe("dark");
    expect(effective.fontSize).toBe("lg");
  });
});
