/** Round currency amounts cleanly to 2 decimal places for INR double-entry payroll math. */
export function roundInr(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/** Mask an Indian PAN (`ABCDE1234F` -> `XXXXX1234F`) when sensitive data access is withheld. */
export function maskPan(pan: string | null | undefined, canViewSensitive: boolean): string | null {
  if (!pan) return null;
  const clean = pan.trim().toUpperCase();
  if (canViewSensitive) return clean;
  if (clean.length <= 4) return "XXXX";
  return `${"X".repeat(clean.length - 4)}${clean.slice(-4)}`;
}

/** Mask a bank account number showing only the final 4 digits. */
export function maskBankAccount(
  accountNo: string | null | undefined,
  canViewSensitive: boolean
): string | null {
  if (!accountNo) return null;
  const clean = accountNo.trim();
  if (canViewSensitive) return clean;
  if (clean.length <= 4) return "XXXX";
  return `${"X".repeat(Math.min(clean.length - 4, 12))}${clean.slice(-4)}`;
}

/** Compute inclusive calendar days between two YYYY-MM-DD dates using UTC noon arithmetic. */
export function calculateLeaveDaysCount(
  startDateIso: string,
  endDateIso: string,
  weeklyOffDays: number[] = [0],
  holidayDates: string[] = []
): number {
  const start = new Date(`${startDateIso}T12:00:00Z`);
  const end = new Date(`${endDateIso}T12:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return 0;
  }
  const holidaySet = new Set(holidayDates);
  const offSet = new Set(weeklyOffDays);
  let days = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    const dow = cursor.getUTCDay();
    if (!offSet.has(dow) && !holidaySet.has(iso)) {
      days += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/** Compute prorated payroll earnings & deductions matching PostgreSQL generate_payroll_batch_tx(). */
export function calculateProratedPayroll(input: {
  monthDays: number;
  lopDays: number;
  overtimeMinutes: number;
  reimbursementsInr: number;
  advanceInstallmentInr: number;
  incentivesInr?: number;
  salary: {
    basicInr: number;
    hraInr: number;
    conveyanceInr: number;
    specialAllowanceInr: number;
    pfEmployeeInr: number;
    ptInr: number;
    tdsInr: number;
    otherDeductionsInr: number;
  };
}) {
  const monthDays = Math.max(input.monthDays, 1);
  const lopDays = Math.min(Math.max(input.lopDays, 0), monthDays);
  const paidDays = Math.max(monthDays - lopDays, 0);
  const prorate = paidDays / monthDays;

  const fullGross = roundInr(
    input.salary.basicInr +
      input.salary.hraInr +
      input.salary.conveyanceInr +
      input.salary.specialAllowanceInr
  );

  const basic = roundInr(input.salary.basicInr * prorate);
  const hra = roundInr(input.salary.hraInr * prorate);
  const otherAllowances = roundInr(
    (input.salary.conveyanceInr + input.salary.specialAllowanceInr) * prorate
  );
  const lopDeduction = roundInr(fullGross - (basic + hra + otherAllowances));
  const overtimePay = roundInr((fullGross / 240) * (Math.max(input.overtimeMinutes, 0) / 60));
  const incentives = roundInr(input.incentivesInr ?? 0);
  const reimbursements = roundInr(input.reimbursementsInr);

  const allowances = roundInr(hra + otherAllowances + incentives + overtimePay + reimbursements);
  const grossEarned = roundInr(basic + allowances);

  const pf = paidDays > 0 ? roundInr(input.salary.pfEmployeeInr) : 0;
  const pt = paidDays > 0 ? roundInr(input.salary.ptInr) : 0;
  const tds = paidDays > 0 ? roundInr(input.salary.tdsInr) : 0;
  const otherDed = paidDays > 0 ? roundInr(input.salary.otherDeductionsInr) : 0;

  const statutoryPlusOther = roundInr(pf + pt + tds + otherDed);
  const advanceRecovery = roundInr(
    Math.min(Math.max(input.advanceInstallmentInr, 0), Math.max(grossEarned - statutoryPlusOther, 0))
  );
  const totalDeductions = roundInr(Math.min(statutoryPlusOther + advanceRecovery, grossEarned));
  const netPay = roundInr(Math.max(grossEarned - totalDeductions, 0));

  return {
    paidDays,
    lopDays,
    basic,
    hra,
    otherAllowances,
    incentives,
    overtimePay,
    reimbursements,
    allowances,
    grossEarned,
    lopDeduction,
    pf,
    pt,
    tds,
    advanceRecovery,
    otherDed,
    totalDeductions,
    netPay,
  };
}

/** Compute rating band automatically from numeric score (1.0 - 5.0). */
export function resolveRatingBand(
  score: number
): "outstanding" | "exceeds" | "meets" | "needs_improvement" | "unsatisfactory" {
  if (score >= 4.5) return "outstanding";
  if (score >= 3.75) return "exceeds";
  if (score >= 2.75) return "meets";
  if (score >= 1.75) return "needs_improvement";
  return "unsatisfactory";
}
