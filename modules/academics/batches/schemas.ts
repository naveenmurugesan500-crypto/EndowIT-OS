import { z } from "zod";
import { isoDateSchema, paginationSchema, uuidSchema } from "@/lib/validations/common";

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

const optionalUuid = uuidSchema
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform((val) => (val && val.length > 0 ? val : null));

export const batchStatusEnum = z.enum(["upcoming", "ongoing", "completed", "cancelled"]);
export const batchModeEnum = z.enum(["offline", "online", "hybrid"]);

export const createBatchSchema = z
  .object({
    courseId: uuidSchema,
    name: z.string().trim().min(2, "Batch name is required").max(150),
    trainerId: optionalUuid,
    branchId: optionalUuid,
    startDate: isoDateSchema,
    endDate: optionalIsoDate,
    scheduleSummary: z.string().trim().min(3, "Schedule summary is required").max(200),
    mode: batchModeEnum.default("offline"),
    capacity: z.coerce
      .number()
      .int("Capacity must be a whole number")
      .min(1, "Capacity must be at least 1")
      .max(500, "Capacity cannot exceed 500"),
    status: batchStatusEnum.default("upcoming"),
  })
  .refine((d) => !d.endDate || d.endDate >= d.startDate, {
    message: "End date must be on or after start date",
    path: ["endDate"],
  });

export const updateBatchSchema = createBatchSchema.safeExtend({
  batchId: uuidSchema,
});

export const transferBatchSchema = z.object({
  enrollmentId: uuidSchema,
  toBatchId: uuidSchema,
  reason: optionalText(500),
});

export const batchFilterSchema = paginationSchema.extend({
  courseId: z.string().optional().default("all"),
  branchId: z.string().optional().default("all"),
  status: z.string().optional().default("all"),
});

export type CreateBatchInput = z.input<typeof createBatchSchema>;
export type UpdateBatchInput = z.input<typeof updateBatchSchema>;
export type TransferBatchInput = z.input<typeof transferBatchSchema>;
export type BatchFilterInput = z.infer<typeof batchFilterSchema>;
