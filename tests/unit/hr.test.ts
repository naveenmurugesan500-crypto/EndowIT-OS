import { describe, expect, it } from "vitest";
import {
  calculateLeaveDaysCount,
  calculateProratedPayroll,
  maskBankAccount,
  maskPan,
  resolveRatingBand,
} from "@/modules/hr/utils";
import {
  employeeCreateSchema,
  leaveApplySchema,
  reversePayrollBatchSchema,
  salaryStructureSchema,
  updatePayrollRunAdjustmentSchema,
} from "@/modules/hr/validations";

describe("HR & Payroll pure domain helpers and validations", () => {
  it("masks PAN and bank account numbers for unauthorized viewers", () => {
    expect(maskPan("ABCDE1234F", false)).toBe("XXXXXX234F");
    expect(maskPan("ABCDE1234F", true)).toBe("ABCDE1234F");
    expect(maskBankAccount("123456789012", false)).toBe("XXXXXXXX9012");
    expect(maskBankAccount("123456789012", true)).toBe("123456789012");
  });

  it("calculates leave days excluding weekly offs (Sunday=0) and holidays", () => {
    // 2026-12-14 (Mon) to 2026-12-20 (Sun): 6 weekdays + 1 Sunday
    expect(calculateLeaveDaysCount("2026-12-14", "2026-12-20", [0], [])).toBe(6);
    // With Wednesday holiday
    expect(calculateLeaveDaysCount("2026-12-14", "2026-12-20", [0], ["2026-12-16"])).toBe(5);
    // Reversed range yields 0
    expect(calculateLeaveDaysCount("2026-12-20", "2026-12-14", [0], [])).toBe(0);
  });

  it("calculates prorated monthly payroll with LOP, overtime, reimbursements, and capped advance recovery", () => {
    const result = calculateProratedPayroll({
      monthDays: 30,
      lopDays: 3, // 27 paid days = 90%
      overtimeMinutes: 240, // 4 hours -> (48000 / 240) * 4 = 800
      reimbursementsInr: 1200,
      advanceInstallmentInr: 5000,
      incentivesInr: 2000,
      salary: {
        basicInr: 30000,
        hraInr: 12000,
        conveyanceInr: 3000,
        specialAllowanceInr: 3000, // Full gross = 48000
        pfEmployeeInr: 1800,
        ptInr: 200,
        tdsInr: 1000,
        otherDeductionsInr: 0,
      },
    });

    expect(result.paidDays).toBe(27);
    expect(result.basic).toBe(27000);
    expect(result.hra).toBe(10800);
    expect(result.otherAllowances).toBe(5400);
    expect(result.lopDeduction).toBe(4800);
    expect(result.overtimePay).toBe(800);
    expect(result.grossEarned).toBe(47200);
    expect(result.totalDeductions).toBe(8000);
    expect(result.netPay).toBe(39200);
  });

  it("caps advance recovery and statutory deductions so net pay never goes negative", () => {
    const result = calculateProratedPayroll({
      monthDays: 30,
      lopDays: 29,
      overtimeMinutes: 0,
      reimbursementsInr: 0,
      advanceInstallmentInr: 5000,
      salary: {
        basicInr: 30000,
        hraInr: 0,
        conveyanceInr: 0,
        specialAllowanceInr: 0,
        pfEmployeeInr: 1800,
        ptInr: 200,
        tdsInr: 0,
        otherDeductionsInr: 0,
      },
    });
    expect(result.grossEarned).toBe(1000);
    expect(result.totalDeductions).toBe(1000);
    expect(result.netPay).toBe(0);
  });

  it("maps performance scores to exact rating bands", () => {
    expect(resolveRatingBand(4.8)).toBe("outstanding");
    expect(resolveRatingBand(4.0)).toBe("exceeds");
    expect(resolveRatingBand(3.0)).toBe("meets");
    expect(resolveRatingBand(2.0)).toBe("needs_improvement");
    expect(resolveRatingBand(1.2)).toBe("unsatisfactory");
  });

  it("validates Zod HR schemas including leave date ordering and reversal reasons", () => {
    const validEmp = employeeCreateSchema.safeParse({
      branchId: "11111111-1111-4111-8111-111111111111",
      fullName: "Ravi Kumar",
      phone: "9876543210",
      departmentId: "11111111-1111-4111-8111-111111111112",
      designationId: "11111111-1111-4111-8111-111111111113",
      shiftId: "11111111-1111-4111-8111-111111111114",
      joiningDate: "2026-12-01",
      baseSalaryInr: 45000,
    });
    expect(validEmp.success).toBe(true);

    const badLeave = leaveApplySchema.safeParse({
      employeeId: "11111111-1111-4111-8111-111111111111",
      leaveTypeId: "11111111-1111-4111-8111-111111111112",
      startDate: "2026-12-20",
      endDate: "2026-12-15",
      reason: "Medical checkup",
    });
    expect(badLeave.success).toBe(false);

    const badRev = reversePayrollBatchSchema.safeParse({
      batchId: "11111111-1111-4111-8111-111111111111",
      reversalDate: "2026-12-16",
      reason: "no",
    });
    expect(badRev.success).toBe(false);

    const validSalary = salaryStructureSchema.safeParse({
      employeeId: "11111111-1111-4111-8111-111111111111",
      effectiveFrom: "2026-12-01",
      basicInr: 30000,
      hraInr: 12000,
      conveyanceInr: 3000,
      specialAllowanceInr: 5000,
      pfEmployeeInr: 1800,
      ptInr: 200,
    });
    expect(validSalary.success).toBe(true);

    const adj = updatePayrollRunAdjustmentSchema.safeParse({
      runId: "11111111-1111-4111-8111-111111111111",
      incentivesInr: 1500,
      overtimePayInr: 0,
      otherDeductionsInr: 200,
      tdsDeductionInr: 0,
    });
    expect(adj.success).toBe(true);
  });
});
