export type GstTaxMode = "inclusive" | "exclusive" | "exempt";
export type GstSupplyType = "intra_state" | "inter_state" | "exempt";

export const DEFAULT_EDU_SAC_CODE = "999293";

export const INDIAN_STATE_CODES = [
  { code: "29", name: "Karnataka" },
  { code: "27", name: "Maharashtra" },
  { code: "33", name: "Tamil Nadu" },
  { code: "36", name: "Telangana" },
  { code: "32", name: "Kerala" },
  { code: "07", name: "Delhi" },
  { code: "24", name: "Gujarat" },
  { code: "19", name: "West Bengal" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "08", name: "Rajasthan" },
] as const;

export function roundINR(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface GstSplitInput {
  amountInr: number;
  taxRatePct: number;
  taxMode: GstTaxMode;
  gstType: GstSupplyType;
}

export interface GstSplitResult {
  subtotalInr: number;
  taxInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalInr: number;
  effectiveRatePct: number;
}

/** Compute Indian GST breakdown matching PostgreSQL ROUND(..., 2) logic to the paisa. */
export function computeGSTSplit(input: GstSplitInput): GstSplitResult {
  const safeAmount = Math.max(0, roundINR(input.amountInr));
  const isExempt = input.taxMode === "exempt" || input.gstType === "exempt" || input.taxRatePct <= 0;
  const effectiveRatePct = isExempt ? 0 : roundINR(input.taxRatePct);

  let subtotalInr: number;
  let taxInr: number;

  if (isExempt) {
    subtotalInr = safeAmount;
    taxInr = 0;
  } else if (input.taxMode === "inclusive") {
    subtotalInr = roundINR(safeAmount / (1 + effectiveRatePct / 100));
    taxInr = roundINR(safeAmount - subtotalInr);
  } else {
    subtotalInr = safeAmount;
    taxInr = roundINR(subtotalInr * (effectiveRatePct / 100));
  }

  let cgstInr = 0;
  let sgstInr = 0;
  let igstInr = 0;

  if (taxInr > 0) {
    if (input.gstType === "intra_state") {
      cgstInr = roundINR(taxInr / 2);
      sgstInr = roundINR(taxInr - cgstInr);
    } else if (input.gstType === "inter_state") {
      igstInr = taxInr;
    }
  }

  return {
    subtotalInr,
    taxInr,
    cgstInr,
    sgstInr,
    igstInr,
    totalInr: roundINR(subtotalInr + taxInr),
    effectiveRatePct,
  };
}

export interface JournalLineInput {
  accountId: string;
  debitInr: number;
  creditInr: number;
}

export interface JournalBalanceValidation {
  valid: boolean;
  totalDebit: number;
  totalCredit: number;
  difference: number;
  error?: string;
}

export function validateJournalLinesBalanced(lines: JournalLineInput[]): JournalBalanceValidation {
  if (lines.length < 2) {
    return {
      valid: false,
      totalDebit: 0,
      totalCredit: 0,
      difference: 0,
      error: "A double-entry journal requires at least 2 lines.",
    };
  }

  let totalDebit = 0;
  let totalCredit = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.accountId) {
      return {
        valid: false,
        totalDebit: roundINR(totalDebit),
        totalCredit: roundINR(totalCredit),
        difference: roundINR(Math.abs(totalDebit - totalCredit)),
        error: `Line ${i + 1} is missing an account selection.`,
      };
    }

    const d = roundINR(line.debitInr || 0);
    const c = roundINR(line.creditInr || 0);
    if (d < 0 || c < 0) {
      return {
        valid: false,
        totalDebit: roundINR(totalDebit),
        totalCredit: roundINR(totalCredit),
        difference: roundINR(Math.abs(totalDebit - totalCredit)),
        error: `Line ${i + 1} cannot have negative amounts.`,
      };
    }
    if ((d > 0 && c > 0) || (d === 0 && c === 0)) {
      return {
        valid: false,
        totalDebit: roundINR(totalDebit),
        totalCredit: roundINR(totalCredit),
        difference: roundINR(Math.abs(totalDebit - totalCredit)),
        error: `Line ${i + 1} must specify either a positive debit or a positive credit.`,
      };
    }
    totalDebit = roundINR(totalDebit + d);
    totalCredit = roundINR(totalCredit + c);
  }

  const difference = roundINR(Math.abs(totalDebit - totalCredit));
  if (totalDebit <= 0 || difference !== 0) {
    return {
      valid: false,
      totalDebit,
      totalCredit,
      difference,
      error: `Unbalanced entry: Debit (₹${totalDebit.toFixed(2)}) must equal Credit (₹${totalCredit.toFixed(2)}).`,
    };
  }

  return { valid: true, totalDebit, totalCredit, difference: 0 };
}

export interface NetGstSummary {
  totalOutputGst: number;
  totalInputItc: number;
  netPayableCgst: number;
  netPayableSgst: number;
  netPayableIgst: number;
  netPositionInr: number;
}

export function computeNetGstSummary(params: {
  outputCgst: number;
  outputSgst: number;
  outputIgst: number;
  inputCgst: number;
  inputSgst: number;
  inputIgst: number;
}): NetGstSummary {
  const totalOutputGst = roundINR(params.outputCgst + params.outputSgst + params.outputIgst);
  const totalInputItc = roundINR(params.inputCgst + params.inputSgst + params.inputIgst);
  return {
    totalOutputGst,
    totalInputItc,
    netPayableCgst: roundINR(params.outputCgst - params.inputCgst),
    netPayableSgst: roundINR(params.outputSgst - params.inputSgst),
    netPayableIgst: roundINR(params.outputIgst - params.inputIgst),
    netPositionInr: roundINR(totalOutputGst - totalInputItc),
  };
}
