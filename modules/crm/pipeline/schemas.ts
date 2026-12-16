import { z } from "zod";
import { uuidSchema } from "@/lib/validations/common";
import { LEAD_STAGES } from "@/modules/crm/constants";

const stageEnum = z.enum(LEAD_STAGES.map((s) => s.key) as [string, ...string[]]);

export const transitionStageSchema = z.object({
  leadId: uuidSchema,
  toStage: stageEnum,
  reason: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const convertLeadToStudentSchema = z.object({
  leadId: uuidSchema,
  notes: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const pipelineFilterSchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  priority: z.string().optional().default("all"),
  source: z.string().optional().default("all"),
  assignedTo: z.string().optional().default("all"),
  courseId: z.string().optional().default("all"),
});

export type TransitionStageInput = z.input<typeof transitionStageSchema>;
export type ConvertLeadToStudentInput = z.input<typeof convertLeadToStudentSchema>;
export type PipelineFilterInput = z.infer<typeof pipelineFilterSchema>;
