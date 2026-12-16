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

const optionalUuid = uuidSchema
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform((val) => (val && val.length > 0 ? val : null));

const optionalIsoDate = isoDateSchema
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform((val) => (val && val.length > 0 ? val : null));

export const assessmentTypeEnum = z.enum([
  "quiz",
  "assignment",
  "practical",
  "project",
  "final_exam",
]);

export const assessmentStatusEnum = z.enum(["draft", "published", "closed"]);
export const submissionStatusEnum = z.enum([
  "pending",
  "submitted",
  "graded",
  "absent",
  "retest",
]);

export const createAssessmentSchema = z
  .object({
    batchId: uuidSchema,
    moduleId: optionalUuid,
    title: z.string().trim().min(2, "Assessment title is required").max(160),
    assessmentType: assessmentTypeEnum.default("assignment"),
    maxMarks: z.coerce.number().finite().positive("Max marks must be greater than 0").max(1000),
    passingMarks: z.coerce.number().finite().min(0, "Passing marks cannot be negative").max(1000),
    dueDate: optionalIsoDate,
    instructions: optionalText(2000),
    status: assessmentStatusEnum.default("published"),
  })
  .refine((d) => Number(d.passingMarks) <= Number(d.maxMarks), {
    message: "Passing marks cannot exceed max marks",
    path: ["passingMarks"],
  });

export const recordMarksSchema = z.object({
  assessmentId: uuidSchema,
  entries: z
    .array(
      z.object({
        studentId: uuidSchema,
        enrollmentId: uuidSchema,
        marksObtained: z
          .union([z.coerce.number().finite().min(0).max(1000), z.literal(""), z.null()])
          .optional()
          .transform((val) => (typeof val === "number" && !Number.isNaN(val) ? val : null)),
        status: submissionStatusEnum,
        feedback: optionalText(500),
      })
    )
    .min(1, "No student marks provided"),
});

export const assessmentFilterSchema = paginationSchema.extend({
  batchId: z.string().optional().default("all"),
  assessmentType: z.string().optional().default("all"),
});

export type CreateAssessmentInput = z.input<typeof createAssessmentSchema>;
export type RecordMarksInput = z.input<typeof recordMarksSchema>;
export type AssessmentFilterInput = z.infer<typeof assessmentFilterSchema>;
