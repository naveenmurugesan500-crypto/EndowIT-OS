import { describe, expect, it } from "vitest";
import {
  computeGSTSplit,
  computeNetGstSummary,
  validateJournalLinesBalanced,
} from "@/modules/finance/utils";
import {
  createAccountSchema,
  createVendorSchema,
  postJournalSchema,
  transferBankCashSchema,
} from "@/modules/finance/validations";

describe("Finance double-entry and Indian GST utilities", () => {
  it("computes inclusive intra-state 18% GST accurately with CGST/SGST split", () => {
    const res = computeGSTSplit({
      amountInr: 59000,
      taxRatePct: 18,
      taxMode: "inclusive",
      gstType: "intra_state",
    });
    expect(res.subtotalInr).toBe(50000);
    expect(res.taxInr).toBe(9000);
    expect(res.cgstInr).toBe(4500);
    expect(res.sgstInr).toBe(4500);
    expect(res.igstInr).toBe(0);
    expect(res.totalInr).toBe(59000);
  });

  it("computes exclusive inter-state GST with odd paise splitting safely", () => {
    const res = computeGSTSplit({
      amountInr: 1005,
      taxRatePct: 18,
      taxMode: "exclusive",
      gstType: "inter_state",
    });
    expect(res.subtotalInr).toBe(1005);
    expect(res.taxInr).toBe(180.9);
    expect(res.cgstInr).toBe(0);
    expect(res.sgstInr).toBe(0);
    expect(res.igstInr).toBe(180.9);
    expect(res.totalInr).toBe(1185.9);
  });

  it("zeros tax when exempt taxMode or exempt supply is selected", () => {
    const res = computeGSTSplit({
      amountInr: 25000,
      taxRatePct: 18,
      taxMode: "exempt",
      gstType: "intra_state",
    });
    expect(res.subtotalInr).toBe(25000);
    expect(res.taxInr).toBe(0);
    expect(res.totalInr).toBe(25000);
  });

  it("enforces strict double-entry debit = credit > 0 validation", () => {
    expect(
      validateJournalLinesBalanced([
        { accountId: "a1", debitInr: 59000, creditInr: 0 },
        { accountId: "a2", debitInr: 0, creditInr: 50000 },
        { accountId: "a3", debitInr: 0, creditInr: 9000 },
      ])
    ).toMatchObject({ valid: true, totalDebit: 59000, totalCredit: 59000, difference: 0 });

    expect(
      validateJournalLinesBalanced([
        { accountId: "a1", debitInr: 1000, creditInr: 0 },
        { accountId: "a2", debitInr: 0, creditInr: 999.99 },
      ]).valid
    ).toBe(false);

    expect(
      validateJournalLinesBalanced([{ accountId: "a1", debitInr: 100, creditInr: 0 }]).valid
    ).toBe(false);

    expect(
      validateJournalLinesBalanced([
        { accountId: "a1", debitInr: 100, creditInr: 50 },
        { accountId: "a2", debitInr: 0, creditInr: 50 },
      ]).valid
    ).toBe(false);
  });

  it("computes net GST position (Output GST minus Input ITC)", () => {
    const summary = computeNetGstSummary({
      outputCgst: 4500,
      outputSgst: 4500,
      outputIgst: 0,
      inputCgst: 900,
      inputSgst: 900,
      inputIgst: 1800,
    });
    expect(summary.totalOutputGst).toBe(9000);
    expect(summary.totalInputItc).toBe(3600);
    expect(summary.netPayableCgst).toBe(3600);
    expect(summary.netPayableSgst).toBe(3600);
    expect(summary.netPayableIgst).toBe(-1800);
    expect(summary.netPositionInr).toBe(5400);
  });

  it("validates Finance Zod schemas for accounts, GSTINs, journals, and transfers", () => {
    expect(
      createAccountSchema.safeParse({
        code: "5800",
        name: "Guest Lecture Fee",
        accountType: "expense",
        normalBalance: "debit",
      }).success
    ).toBe(true);
    expect(
      createAccountSchema.safeParse({
        code: "99",
        name: "Bad Code",
        accountType: "expense",
        normalBalance: "debit",
      }).success
    ).toBe(false);

    const b1 = "11111111-1111-4111-8111-111111111111";
    const b2 = "22222222-2222-4222-8222-222222222222";
    expect(
      createVendorSchema.safeParse({
        branchId: b1,
        name: "ABC Fiber Pvt Ltd",
        category: "utilities",
        gstin: "29ABCDE1234F1Z5",
      }).success
    ).toBe(true);
    expect(
      createVendorSchema.safeParse({
        branchId: b1,
        name: "ABC Fiber Pvt Ltd",
        category: "utilities",
        gstin: "INVALID-GST",
      }).success
    ).toBe(false);

    expect(
      transferBankCashSchema.safeParse({
        fromAccountId: b1,
        toAccountId: b1,
        amountInr: 1000,
        transferDate: "2026-12-16",
      }).success
    ).toBe(false);
    expect(
      transferBankCashSchema.safeParse({
        fromAccountId: b1,
        toAccountId: b2,
        amountInr: 1000,
        transferDate: "2026-12-16",
      }).success
    ).toBe(true);

    expect(
      postJournalSchema.safeParse({
        branchId: b1,
        entryDate: "2026-12-16",
        description: "Valid journal",
        lines: [
          { accountId: b1, debitInr: 500, creditInr: 0 },
          { accountId: b2, debitInr: 0, creditInr: 500 },
        ],
      }).success
    ).toBe(true);
  });
});
