import { z } from "zod";
import { inrAmountSchema, paginationSchema, uuidSchema } from "@/lib/validations/common";

const optionalText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null));

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .optional()
  .refine((val) => !val || /^https?:\/\/.+/i.test(val), {
    message: "Enter a valid HTTP/HTTPS URL",
  })
  .transform((val) => (val && val.length > 0 ? val : null));

export const courseCategoryEnum = z.enum([
  "it_development",
  "digital_marketing",
  "data_ai",
  "cloud_devops",
  "design",
  "other",
]);

export const deliveryModeEnum = z.enum(["online", "offline", "hybrid"]);

export const createCourseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Course code is required")
    .max(30)
    .regex(/^[A-Za-z0-9\-_]+$/, "Use only letters, numbers, hyphens, or underscores")
    .transform((val) => val.toUpperCase()),
  title: z.string().trim().min(3, "Course name is required").max(160),
  category: courseCategoryEnum,
  durationWeeks: z.coerce
    .number()
    .int("Duration must be whole weeks")
    .min(1, "Minimum duration is 1 week")
    .max(260, "Maximum duration is 260 weeks"),
  baseFeeInr: inrAmountSchema,
  deliveryMode: deliveryModeEnum.default("hybrid"),
  description: optionalText(2000),
  syllabusSummary: optionalText(4000),
  syllabusUrl: optionalUrl,
  isActive: z.boolean().default(true),
});

export const updateCourseSchema = createCourseSchema.extend({
  courseId: uuidSchema,
});

export const toggleCourseStatusSchema = z.object({
  courseId: uuidSchema,
  isActive: z.boolean(),
});

export const upsertCourseModuleSchema = z.object({
  moduleId: uuidSchema.nullable().optional(),
  courseId: uuidSchema,
  moduleOrder: z.coerce.number().int().min(1, "Order must be at least 1").max(200),
  title: z.string().trim().min(2, "Module title is required").max(160),
  description: optionalText(1500),
  durationHours: z.coerce
    .number()
    .finite()
    .min(0.5, "Duration must be at least 0.5 hours")
    .max(500, "Duration cannot exceed 500 hours"),
  isActive: z.boolean().default(true),
});

export const deleteCourseModuleSchema = z.object({
  moduleId: uuidSchema,
  courseId: uuidSchema,
});

export const courseFilterSchema = paginationSchema.extend({
  category: z.string().optional().default("all"),
  deliveryMode: z.string().optional().default("all"),
  status: z.enum(["all", "active", "inactive"]).optional().default("all"),
});

export type CreateCourseInput = z.input<typeof createCourseSchema>;
export type UpdateCourseInput = z.input<typeof updateCourseSchema>;
export type UpsertCourseModuleInput = z.input<typeof upsertCourseModuleSchema>;
export type CourseFilterInput = z.infer<typeof courseFilterSchema>;
