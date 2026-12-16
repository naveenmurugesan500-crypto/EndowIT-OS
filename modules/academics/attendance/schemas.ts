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

const optionalTime = z
  .string()
  .trim()
  .nullable()
  .optional()
  .refine((val) => !val || /^\d{2}:\d{2}(:\d{2})?$/.test(val), {
    message: "Enter time in HH:MM format",
  })
  .transform((val) => (val && val.length > 0 ? val : null));

const optionalUuid = uuidSchema
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform((val) => (val && val.length > 0 ? val : null));

export const attendanceStatusEnum = z.enum(["present", "absent", "late", "leave"]);
export const sessionDeliveryEnum = z.enum(["offline", "online", "hybrid"]);

export const createClassSessionSchema = z
  .object({
    batchId: uuidSchema,
    sessionDate: isoDateSchema,
    startTime: optionalTime,
    endTime: optionalTime,
    topic: z.string().trim().min(2, "Session topic is required").max(200),
    trainerId: optionalUuid,
    deliveryMode: sessionDeliveryEnum.default("offline"),
    locationOrLink: optionalText(300),
  })
  .refine(
    (d) => !d.startTime || !d.endTime || d.endTime > d.startTime,
    { message: "End time must be after start time", path: ["endTime"] }
  );

export const bulkAttendanceSchema = z.object({
  sessionId: uuidSchema,
  entries: z
    .array(
      z.object({
        enrollmentId: uuidSchema,
        status: attendanceStatusEnum,
        remarks: optionalText(300),
      })
    )
    .min(1, "Select at least one student to record attendance"),
});

export const correctAttendanceSchema = z.object({
  attendanceId: uuidSchema,
  newStatus: attendanceStatusEnum,
  newRemarks: optionalText(300),
  reason: z.string().trim().min(3, "Correction reason (min 3 characters) is required").max(500),
});

export const attendanceFilterSchema = paginationSchema.extend({
  batchId: z.string().optional().default("all"),
  dateFrom: z.string().optional().default(""),
  dateTo: z.string().optional().default(""),
});

export type CreateClassSessionInput = z.input<typeof createClassSessionSchema>;
export type BulkAttendanceInput = z.input<typeof bulkAttendanceSchema>;
export type CorrectAttendanceInput = z.input<typeof correctAttendanceSchema>;
export type AttendanceFilterInput = z.infer<typeof attendanceFilterSchema>;
