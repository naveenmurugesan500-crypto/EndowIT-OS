import { z } from "zod";
import {
  indianPhoneSchema,
  inrAmountSchema,
  isoDateSchema,
  positiveInrAmountSchema,
  uuidSchema,
} from "@/lib/validations/common";

const requiredTrimmedString = (label: string, min = 1, max = 120) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters`).max(max);

const optionalTrimmedString = (max = 300) => z.string().trim().max(max).optional().or(z.literal(""));

const monthYearSchema = z.string().regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM format");
const timeSchema = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Valid HH:MM time required");
const nonNegMoney = inrAmountSchema;
const posMoney = positiveInrAmountSchema;

export const departmentSchema = z.object({
  id: uuidSchema.optional(),
  code: requiredTrimmedString("Department code", 2, 30).toLowerCase(),
  name: requiredTrimmedString("Department name", 2, 80),
  description: optionalTrimmedString(300),
  isActive: z.boolean().default(true),
});

export const designationSchema = z.object({
  id: uuidSchema.optional(),
  code: requiredTrimmedString("Designation code", 2, 30).toUpperCase(),
  title: requiredTrimmedString("Designation title", 2, 80),
  departmentId: uuidSchema.optional().nullable(),
  levelGrade: optionalTrimmedString(20),
  isActive: z.boolean().default(true),
});

export const workShiftSchema = z.object({
  id: uuidSchema.optional(),
  code: requiredTrimmedString("Shift code", 2, 20).toUpperCase(),
  name: requiredTrimmedString("Shift name", 2, 80),
  startTime: timeSchema,
  endTime: timeSchema,
  breakMinutes: z.coerce.number().int().min(0).max(180).default(60),
  graceLateMinutes: z.coerce.number().int().min(0).max(120).default(15),
  earlyExitGraceMinutes: z.coerce.number().int().min(0).max(120).default(15),
  weeklyOffDays: z.array(z.coerce.number().int().min(0).max(6)).min(1).default([0]),
  isActive: z.boolean().default(true),
});

export const holidaySchema = z.object({
  branchId: uuidSchema.optional().nullable(),
  holidayDate: isoDateSchema,
  name: requiredTrimmedString("Holiday name", 2, 100),
  isOptional: z.boolean().default(false),
});

export const employeeCreateSchema = z.object({
  branchId: uuidSchema,
  profileId: uuidSchema.optional().nullable(),
  fullName: requiredTrimmedString("Full name", 2, 120),
  email: z.string().trim().email("Valid email required").optional().or(z.literal("")),
  personalEmail: z
    .string()
    .trim()
    .email("Valid personal email address required")
    .optional()
    .or(z.literal("")),
  phone: indianPhoneSchema,
  dateOfBirth: isoDateSchema.optional().or(z.literal("")),
  gender: z.enum(["male", "female", "other"]).optional().or(z.literal("")),
  address: optionalTrimmedString(300),
  city: optionalTrimmedString(80),
  departmentId: uuidSchema,
  designationId: uuidSchema,
  reportingManagerId: uuidSchema.optional().nullable(),
  shiftId: uuidSchema,
  joiningDate: isoDateSchema,
  employmentType: z.enum(["full_time", "part_time", "contract"]).default("full_time"),
  status: z.enum(["active", "probation", "on_leave", "resigned", "terminated"]).default("active"),
  baseSalaryInr: nonNegMoney.default(0),
  emergencyContactName: optionalTrimmedString(100),
  emergencyContactPhone: optionalTrimmedString(20),
  emergencyContactRelation: optionalTrimmedString(60),
  panNumber: optionalTrimmedString(20),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9\s-]{6,34}$/, "Bank account number must be 6-34 characters")
    .optional()
    .or(z.literal("")),
  bankName: optionalTrimmedString(100),
  ifscCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, "Valid 11-character Indian IFSC required (e.g. HDFC0001234)")
    .optional()
    .or(z.literal("")),
  uanNumber: optionalTrimmedString(20),
  aadhaarNumber: z
    .string()
    .trim()
    .regex(/^\d{4}[\s-]?\d{4}[\s-]?\d{4}$/, "Aadhaar number must be exactly 12 digits")
    .optional()
    .or(z.literal("")),
  aadhaarLast4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Aadhaar last 4 must be 4 digits")
    .optional()
    .or(z.literal("")),
});

export const employeeUpdateSchema = employeeCreateSchema.extend({
  id: uuidSchema,
  exitDate: isoDateSchema.optional().or(z.literal("")),
});

export const staffAttendanceMarkSchema = z.object({
  employeeId: uuidSchema,
  attendanceDate: isoDateSchema,
  status: z.enum(["present", "absent", "half_day", "on_leave", "holiday"]),
  checkInTime: timeSchema.optional().or(z.literal("")),
  checkOutTime: timeSchema.optional().or(z.literal("")),
  overtimeMinutes: z.coerce.number().int().min(0).max(720).default(0),
  notes: optionalTrimmedString(300),
});

export const clockAttendanceSchema = z.object({
  employeeId: uuidSchema,
  attendanceDate: isoDateSchema,
  mode: z.enum(["check_in", "check_out"]),
  notes: optionalTrimmedString(200),
});

export const bulkAttendanceMarkSchema = z.object({
  branchId: uuidSchema,
  attendanceDate: isoDateSchema,
  entries: z
    .array(
      z.object({
        employeeId: uuidSchema,
        status: z.enum(["present", "absent", "half_day", "on_leave", "holiday"]),
        overtimeMinutes: z.coerce.number().int().min(0).max(720).default(0),
        notes: optionalTrimmedString(200),
      })
    )
    .min(1, "Select at least one employee"),
});

export const leaveApplySchema = z
  .object({
    employeeId: uuidSchema,
    leaveTypeId: uuidSchema,
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    reason: requiredTrimmedString("Leave reason", 3, 400),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: "End date must be on or after start date",
    path: ["endDate"],
  });

export const leaveReviewSchema = z.object({
  leaveRequestId: uuidSchema,
  decision: z.enum(["approved", "rejected"]),
  reviewNotes: optionalTrimmedString(300),
});

export const salaryStructureSchema = z.object({
  employeeId: uuidSchema,
  effectiveFrom: isoDateSchema,
  basicInr: nonNegMoney,
  hraInr: nonNegMoney.default(0),
  conveyanceInr: nonNegMoney.default(0),
  specialAllowanceInr: nonNegMoney.default(0),
  pfEmployeeInr: nonNegMoney.default(0),
  ptInr: nonNegMoney.default(0),
  tdsInr: nonNegMoney.default(0),
  otherDeductionsInr: nonNegMoney.default(0),
  notes: optionalTrimmedString(300),
});

export const salaryAdvanceRequestSchema = z.object({
  employeeId: uuidSchema,
  requestDate: isoDateSchema,
  amountInr: posMoney,
  monthlyInstallmentInr: posMoney,
  reason: requiredTrimmedString("Advance reason", 3, 300),
});

export const salaryAdvanceDisburseSchema = z.object({
  advanceId: uuidSchema,
  bankAccountId: uuidSchema,
});

export const generatePayrollBatchSchema = z.object({
  branchId: uuidSchema,
  monthYear: monthYearSchema,
  notes: optionalTrimmedString(300),
});

export const updatePayrollRunAdjustmentSchema = z.object({
  runId: uuidSchema,
  incentivesInr: nonNegMoney,
  overtimePayInr: nonNegMoney,
  otherDeductionsInr: nonNegMoney,
  tdsDeductionInr: nonNegMoney,
});

export const approvePayrollBatchSchema = z.object({
  batchId: uuidSchema,
  accrualDate: isoDateSchema,
});

export const payPayrollBatchSchema = z.object({
  batchId: uuidSchema,
  bankAccountId: uuidSchema,
  paidOn: isoDateSchema,
  paymentReference: optionalTrimmedString(100),
});

export const reversePayrollBatchSchema = z.object({
  batchId: uuidSchema,
  reversalDate: isoDateSchema,
  reason: requiredTrimmedString("Reversal reason", 3, 300),
});

export const reimbursementCreateSchema = z.object({
  employeeId: uuidSchema,
  claimDate: isoDateSchema,
  category: z.enum(["travel", "internet", "training", "medical", "meals", "office", "other"]),
  title: requiredTrimmedString("Claim title", 3, 120),
  description: optionalTrimmedString(400),
  amountInr: posMoney,
});

export const reimbursementPaySchema = z.object({
  reimbursementId: uuidSchema,
  bankAccountId: uuidSchema,
  payDate: isoDateSchema,
});

export const performanceCycleSchema = z
  .object({
    code: requiredTrimmedString("Cycle code", 2, 30).toUpperCase(),
    name: requiredTrimmedString("Cycle name", 3, 100),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    status: z.enum(["draft", "active", "closed"]).default("active"),
  })
  .refine((v) => v.endDate >= v.startDate, {
    message: "End date must be on or after start date",
    path: ["endDate"],
  });

export const performanceReviewSchema = z.object({
  cycleId: uuidSchema,
  employeeId: uuidSchema,
  goalsSummary: requiredTrimmedString("Goals summary", 3, 500),
  achievements: optionalTrimmedString(500),
  ratingScore: z.coerce.number().min(1).max(5),
  recommendedIncrementPct: z.coerce.number().min(0).max(100).default(0),
  reviewerComments: optionalTrimmedString(500),
  status: z.enum(["draft", "submitted", "acknowledged"]).default("submitted"),
});
