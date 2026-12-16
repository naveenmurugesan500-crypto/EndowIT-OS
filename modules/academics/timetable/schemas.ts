import { z } from "zod";
import { isoDateSchema, paginationSchema, uuidSchema } from "@/lib/validations/common";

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

const timeString = z
  .string()
  .trim()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Enter time in HH:MM format");

export const upsertTimetableSlotSchema = z
  .object({
    slotId: optionalUuid,
    batchId: uuidSchema,
    trainerId: uuidSchema,
    dayOfWeek: z.coerce.number().int().min(1).max(7),
    startTime: timeString,
    endTime: timeString,
    deliveryMode: z.enum(["offline", "online", "hybrid"]).default("offline"),
    locationOrLink: z.string().trim().min(2, "Location or meeting link is required").max(300),
    effectiveFrom: isoDateSchema,
    effectiveTo: optionalIsoDate,
    isActive: z.boolean().default(true),
  })
  .refine((d) => d.endTime > d.startTime, {
    message: "End time must be after start time",
    path: ["endTime"],
  })
  .refine((d) => !d.effectiveTo || d.effectiveTo >= d.effectiveFrom, {
    message: "Effective end date must be on or after start date",
    path: ["effectiveTo"],
  });

export const rescheduleTimetableSlotSchema = z
  .object({
    timetableSlotId: uuidSchema,
    originalDate: isoDateSchema,
    newDate: isoDateSchema,
    newStartTime: timeString,
    newEndTime: timeString,
    newTrainerId: optionalUuid,
    newLocationOrLink: z.string().trim().max(300).nullable().optional(),
    reason: z.string().trim().min(3, "Reschedule reason (min 3 chars) is required").max(500),
  })
  .refine((d) => d.newEndTime > d.newStartTime, {
    message: "New end time must be after new start time",
    path: ["newEndTime"],
  });

export const timetableFilterSchema = paginationSchema.extend({
  batchId: z.string().optional().default("all"),
  trainerId: z.string().optional().default("all"),
});

export type UpsertTimetableSlotInput = z.input<typeof upsertTimetableSlotSchema>;
export type RescheduleTimetableSlotInput = z.input<typeof rescheduleTimetableSlotSchema>;
export type TimetableFilterInput = z.infer<typeof timetableFilterSchema>;
