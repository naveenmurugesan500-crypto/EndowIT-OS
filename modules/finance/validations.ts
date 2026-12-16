import { z } from "zod";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

const optionalUuid = z
  .union([z.string().uuid(), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v && v.length > 0 ? v : null));

const optionalText = (max = 500) =>
  z
    .union([z.string().trim().max(max), z.literal(""), z.null()])
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

export const createAccountSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Use a 4-digit account code (e.g. 5800)"),
  name: z.string().trim().min(3, "Account name must be at least 3 characters").max(120),
  accountType: z.enum(["asset", "liability", "equity", "income", "expense"]),
  subType: optionalText(60),
  normalBalance: z.enum(["debit", "credit"]),
  parentId: optionalUuid,
  description: optionalText(300),
  isGroup: z.boolean().default(false),
});

export const toggleAccountActiveSchema = z.object({
  accountId: z.string().uuid(),
  isActive: z.boolean(),
});

export const createPeriodSchema = z.object({
  code: z.string().trim().min(3).max(32),
  name: z.string().trim().min(3).max(120),
  startDate: isoDate,
  endDate: isoDate,
  notes: optionalText(300),
});

export const updatePeriodStatusSchema = z.object({
  periodId: z.string().uuid(),
  status: z.enum(["open", "closed", "locked"]),
});

export const journalLineSchema = z
  .object({
    accountId: z.string().uuid("Select a GL account"),
    debitInr: z.coerce.number().min(0).max(999999999),
    creditInr: z.coerce.number().min(0).max(999999999),
    description: optionalText(240),
    studentId: optionalUuid,
    vendorId: optionalUuid,
  })
  .refine(
    (l) => (l.debitInr > 0 && l.creditInr === 0) || (l.creditInr > 0 && l.debitInr === 0),
    "Each line must have either a positive debit or positive credit"
  );

export const postJournalSchema = z.object({
  branchId: z.string().uuid("Select a branch"),
  entryDate: isoDate,
  description: z.string().trim().min(3, "Enter a narration").max(300),
  sourceType: z.enum(["manual", "opening_balance"]).default("manual"),
  referenceNo: optionalText(80),
  lines: z.array(journalLineSchema).min(2, "At least two lines are required"),
});

export const reverseJournalSchema = z.object({
  journalEntryId: z.string().uuid(),
  reversalDate: isoDate,
  reason: z.string().trim().min(3, "Reversal reason must be at least 3 characters").max(300),
});

export const generateEnrollmentInvoiceSchema = z.object({
  enrollmentId: z.string().uuid(),
  issueDate: isoDate.optional(),
  dueDate: isoDate.optional(),
  taxMode: z.enum(["inclusive", "exclusive", "exempt"]).default("inclusive"),
  gstType: z.enum(["intra_state", "inter_state", "exempt"]).default("intra_state"),
  taxRatePct: z.coerce.number().min(0).max(28).default(18),
  sacCode: z.string().trim().min(4).max(12).default("999293"),
  placeOfSupply: z.string().trim().min(2).max(80).default("Karnataka"),
  studentGstin: optionalText(20),
  notes: optionalText(400),
});

export const createStandaloneInvoiceSchema = z.object({
  studentId: z.string().uuid("Select a student"),
  description: z.string().trim().min(3, "Enter fee description").max(200),
  amountInr: z.coerce.number().positive("Amount must be greater than zero"),
  issueDate: isoDate.optional(),
  dueDate: isoDate.optional(),
  taxMode: z.enum(["inclusive", "exclusive", "exempt"]).default("inclusive"),
  gstType: z.enum(["intra_state", "inter_state", "exempt"]).default("intra_state"),
  taxRatePct: z.coerce.number().min(0).max(28).default(18),
  sacCode: z.string().trim().min(4).max(12).default("999293"),
  notes: optionalText(400),
});

export const issueCreditNoteSchema = z.object({
  invoiceId: z.string().uuid(),
  amountInr: z.coerce.number().positive("Credit note amount must be positive"),
  reason: z.string().trim().min(3, "Reason is required").max(300),
  issueDate: isoDate.optional(),
});

export const voidInvoiceSchema = z.object({
  invoiceId: z.string().uuid(),
  reason: z.string().trim().min(3, "Void reason is required").max(300),
});

export const paymentAllocationItemSchema = z.object({
  invoice_id: z.string().uuid(),
  allocated_inr: z.coerce.number().positive(),
});

export const recordPaymentSchema = z.object({
  studentId: z.string().uuid("Select a student"),
  bankAccountId: z.string().uuid("Select a deposit account"),
  amountInr: z.coerce.number().positive("Payment amount must be greater than zero"),
  method: z.enum(["upi", "bank_transfer", "card", "cash", "cheque", "online_gateway"]),
  paymentDate: isoDate.optional(),
  referenceNo: optionalText(100),
  allocations: z.array(paymentAllocationItemSchema).default([]),
  notes: optionalText(400),
  idempotencyKey: optionalText(120),
});

export const refundPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  bankAccountId: z.string().uuid("Select a bank/cash account"),
  amountInr: z.coerce.number().positive("Refund amount must be positive"),
  method: z.enum(["upi", "bank_transfer", "card", "cash", "cheque", "online_gateway"]),
  reason: z.string().trim().min(3, "Refund reason is required").max(300),
  refundDate: isoDate.optional(),
  referenceNo: optionalText(100),
});

export const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const createVendorSchema = z.object({
  branchId: z.string().uuid(),
  name: z.string().trim().min(2).max(150),
  category: z.enum([
    "rent",
    "utilities",
    "marketing",
    "software",
    "equipment",
    "trainers",
    "office_supplies",
    "travel",
    "other",
  ]),
  gstin: optionalText(20).refine((v) => !v || gstinPattern.test(v), "Invalid 15-character GSTIN format"),
  stateCode: z.string().trim().length(2).default("29"),
  stateName: z.string().trim().min(2).max(60).default("Karnataka"),
  email: optionalText(120),
  phone: optionalText(30),
  address: optionalText(300),
});

export const createVendorBillSchema = z.object({
  branchId: z.string().uuid(),
  vendorId: z.string().uuid("Select a vendor"),
  expenseAccountId: z.string().uuid("Select an expense GL account"),
  billDate: isoDate,
  dueDate: isoDate,
  subtotalInr: z.coerce.number().positive("Bill subtotal must be positive"),
  gstType: z.enum(["intra_state", "inter_state", "exempt"]).default("exempt"),
  taxRatePct: z.coerce.number().min(0).max(28).default(0),
  vendorInvoiceRef: optionalText(100),
  notes: optionalText(400),
});

export const payVendorBillSchema = z.object({
  vendorBillId: z.string().uuid(),
  bankAccountId: z.string().uuid("Select a bank/cash account"),
  amountInr: z.coerce.number().positive("Payment must be positive"),
  method: z.enum(["upi", "bank_transfer", "card", "cash", "cheque"]),
  paymentDate: isoDate.optional(),
  referenceNo: optionalText(100),
  notes: optionalText(300),
});

export const createExpenseSchema = z.object({
  branchId: z.string().uuid(),
  expenseDate: isoDate,
  category: z.enum([
    "rent",
    "utilities",
    "marketing",
    "salaries",
    "software",
    "equipment",
    "trainers",
    "office_supplies",
    "travel",
    "other",
  ]),
  vendorId: optionalUuid,
  vendorName: z.string().trim().min(2, "Enter vendor or payee name").max(150),
  description: z.string().trim().min(3, "Enter expense description").max(300),
  subtotalInr: z.coerce.number().positive("Expense amount must be positive"),
  gstType: z.enum(["intra_state", "inter_state", "exempt"]).default("exempt"),
  taxRatePct: z.coerce.number().min(0).max(28).default(0),
  paymentMethod: z.enum(["upi", "bank_transfer", "card", "cash", "cheque"]),
  referenceNo: optionalText(100),
});

export const approvePayExpenseSchema = z.object({
  expenseId: z.string().uuid(),
  bankAccountId: z.string().uuid("Select paying bank/cash account"),
  expenseAccountId: z.string().uuid("Select expense GL account"),
});

export const createBankAccountSchema = z.object({
  branchId: z.string().uuid(),
  glAccountId: z.string().uuid("Select a Cash/Bank GL account"),
  name: z.string().trim().min(3).max(120),
  accountKind: z.enum(["cash", "bank", "payment_gateway"]),
  bankName: optionalText(100),
  accountNumberMasked: optionalText(30),
  ifscCode: optionalText(20),
});

export const transferBankCashSchema = z
  .object({
    fromAccountId: z.string().uuid("Select source account"),
    toAccountId: z.string().uuid("Select destination account"),
    amountInr: z.coerce.number().positive("Transfer amount must be positive"),
    transferDate: isoDate,
    referenceNo: optionalText(80),
    notes: optionalText(200),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, "Source and destination accounts must differ");

export const reconcileBankTxSchema = z.object({
  transactionId: z.string().uuid(),
  statementDate: isoDate,
  isReconciled: z.boolean().default(true),
});

export const updateBranchGstSchema = z.object({
  branchId: z.string().uuid(),
  gstin: optionalText(20).refine((v) => !v || gstinPattern.test(v), "Invalid 15-character GSTIN format"),
  stateCode: z.string().trim().length(2),
  stateName: z.string().trim().min(2).max(60),
  defaultSacCode: z.string().trim().min(4).max(12).default("999293"),
});
