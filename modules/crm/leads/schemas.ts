import { z } from "zod";
import { inrAmountSchema, paginationSchema, uuidSchema } from "@/lib/validations/common";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGES } from "@/modules/crm/constants";

const stageEnum = z.enum(LEAD_STAGES.map((s) => s.key) as [string, ...string[]]);
const priorityEnum = z.enum(LEAD_PRIORITIES);
const sourceEnum = z.enum(LEAD_SOURCES.map((s) => s.key) as [string, ...string[]]);

const normalizedPhoneField = z
  .string()
  .trim()
  .min(7, "Phone number is required")
  .refine((val) => normalizeIndianPhone(val) !== null, {
    message: "Enter a valid Indian mobile number (with or without +91) or international digits",
  });

const optionalUuid = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || z.string().uuid().safeParse(val).success, {
    message: "Invalid identifier",
  });

export const createLeadSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  phone: normalizedPhoneField,
  email: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val.toLowerCase() : null))
    .refine((val) => val === null || z.string().email().safeParse(val).success, {
      message: "Enter a valid email address",
    }),
  city: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  interestedCourseId: optionalUuid,
  sourceId: optionalUuid,
  source: sourceEnum.default("manual"),
  campaignId: optionalUuid,
  adsetName: z
    .string()
    .trim()
    .max(150)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  adName: z
    .string()
    .trim()
    .max(150)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  assignedTo: optionalUuid,
  priority: priorityEnum.default("medium"),
  expectedValueInr: inrAmountSchema.default(0),
  notes: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const updateLeadSchema = createLeadSchema.extend({
  leadId: uuidSchema,
  stage: stageEnum,
});

export const assignLeadSchema = z.object({
  leadId: uuidSchema,
  assignedTo: optionalUuid,
  reason: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const addLeadActivitySchema = z.object({
  leadId: uuidSchema,
  activityType: z.enum(["note", "call"]),
  summary: z.string().trim().min(2, "Activity note is required").max(1000),
});

export const leadFilterSchema = paginationSchema.extend({
  stage: z.string().optional().default("all"),
  priority: z.string().optional().default("all"),
  source: z.string().optional().default("all"),
  assignedTo: z.string().optional().default("all"),
  courseId: z.string().optional().default("all"),
  archived: z.enum(["active", "archived"]).optional().default("active"),
});

export const rawImportLeadRowSchema = z.object({
  fullName: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  phone: normalizedPhoneField,
  email: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val.toLowerCase() : null))
    .refine((val) => val === null || z.string().email().safeParse(val).success, {
      message: "Invalid email",
    }),
  city: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  source: sourceEnum.optional().default("manual"),
  courseCodeOrTitle: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  adsetName: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  adName: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  priority: priorityEnum.optional().default("medium"),
  externalLeadId: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  notes: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const previewLeadImportSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  rows: z.array(z.record(z.string(), z.unknown())).min(1, "Import file contains no rows").max(500, "Maximum 500 rows per import batch"),
});

export const commitLeadImportSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  idempotencyKey: z.string().trim().min(8).max(120),
  campaignId: optionalUuid,
  assignedTo: optionalUuid,
  rows: z.array(rawImportLeadRowSchema).min(1).max(500),
});

export type CreateLeadInput = z.input<typeof createLeadSchema>;
export type UpdateLeadInput = z.input<typeof updateLeadSchema>;
export type AssignLeadInput = z.input<typeof assignLeadSchema>;
export type AddLeadActivityInput = z.input<typeof addLeadActivitySchema>;
export type LeadFilterInput = z.infer<typeof leadFilterSchema>;
export type RawImportLeadRow = z.infer<typeof rawImportLeadRowSchema>;
