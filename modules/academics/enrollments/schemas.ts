import { z } from "zod";
import { inrAmountSchema, isoDateSchema, paginationSchema, uuidSchema } from "@/lib/validations/common";

const optionalText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null));

const optionalIsoDate = isoDateSchema
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform((val) => (val && val.length > 0 ? val : null));

export const enrollmentStatusEnum = z.enum(["active", "paused", "completed", "dropped", "cancelled"]);
export const enrollmentPaymentStatusEnum = z.enum([
  "pending",
  "unpaid",
  "invoiced",
  "partially_paid",
  "paid",
  "waived",
  "refunded",
]);

export const createEnrollmentSchema = z
  .object({
    studentId: uuidSchema,
    batchId: uuidSchema,
    totalFeeInr: inrAmountSchema,
    discountInr: inrAmountSchema.default(0),
    discountReason: optionalText(300),
    invoiceReference: optionalText(80),
    paymentStatus: enrollmentPaymentStatusEnum.default("pending"),
    enrolledOn: optionalIsoDate,
    notes: optionalText(1000),
  })
  .refine((d) => Number(d.discountInr) <= Number(d.totalFeeInr), {
    message: "Discount cannot exceed the course fee snapshot",
    path: ["discountInr"],
  })
  .refine((d) => Number(d.discountInr) === 0 || Boolean(d.discountReason), {
    message: "Provide a discount reason when applying a discount",
    path: ["discountReason"],
  });

export const updateEnrollmentStatusSchema = z
  .object({
    enrollmentId: uuidSchema,
    status: enrollmentStatusEnum,
    paymentStatus: enrollmentPaymentStatusEnum.optional(),
    invoiceReference: optionalText(80),
    reason: optionalText(500),
  })
  .refine(
    (d) =>
      (d.status !== "cancelled" && d.status !== "dropped") ||
      Boolean(d.reason && d.reason.length >= 3),
    {
      message: "Cancellation or drop reason (minimum 3 characters) is required",
      path: ["reason"],
    }
  );

export const enrollmentFilterSchema = paginationSchema.extend({
  batchId: z.string().optional().default("all"),
  courseId: z.string().optional().default("all"),
  status: z.string().optional().default("all"),
  paymentStatus: z.string().optional().default("all"),
});

export type CreateEnrollmentInput = z.input<typeof createEnrollmentSchema>;
export type UpdateEnrollmentStatusInput = z.input<typeof updateEnrollmentStatusSchema>;
export type EnrollmentFilterInput = z.infer<typeof enrollmentFilterSchema>;
