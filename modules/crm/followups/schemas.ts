import { z } from "zod";
import { paginationSchema, uuidSchema } from "@/lib/validations/common";
import { FOLLOWUP_CHANNELS } from "@/modules/crm/constants";

const channelEnum = z.enum(FOLLOWUP_CHANNELS);

const optionalUuid = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || z.string().uuid().safeParse(val).success, {
    message: "Invalid identifier",
  });

export const createFollowUpSchema = z.object({
  leadId: uuidSchema,
  assignedTo: optionalUuid,
  scheduledAtIst: z.string().trim().min(10, "Scheduled date and time (IST) is required"),
  reminderAtIst: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  channel: channelEnum.default("call"),
  notes: z
    .string()
    .trim()
    .max(1500)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export const completeFollowUpSchema = z.object({
  followUpId: uuidSchema,
  outcome: z.string().trim().min(2, "Call outcome summary is required").max(300),
  notes: z
    .string()
    .trim()
    .max(1500)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const rescheduleFollowUpSchema = z.object({
  followUpId: uuidSchema,
  nextScheduledAtIst: z.string().trim().min(10, "New date and time (IST) is required"),
  nextReminderAtIst: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  notes: z
    .string()
    .trim()
    .max(1500)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export const cancelFollowUpSchema = z.object({
  followUpId: uuidSchema,
  reason: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const followUpFilterSchema = paginationSchema.extend({
  bucket: z.enum(["today", "upcoming", "overdue", "completed", "all"]).optional().default("today"),
  assignedTo: z.string().optional().default("all"),
  channel: z.string().optional().default("all"),
});

export type CreateFollowUpInput = z.input<typeof createFollowUpSchema>;
export type CompleteFollowUpInput = z.input<typeof completeFollowUpSchema>;
export type RescheduleFollowUpInput = z.input<typeof rescheduleFollowUpSchema>;
export type FollowUpFilterInput = z.infer<typeof followUpFilterSchema>;
