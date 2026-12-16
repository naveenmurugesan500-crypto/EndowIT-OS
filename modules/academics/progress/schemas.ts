import { z } from "zod";
import { paginationSchema, uuidSchema } from "@/lib/validations/common";

export const toggleModuleProgressSchema = z.object({
  enrollmentId: uuidSchema,
  courseModuleId: uuidSchema,
  isCompleted: z.boolean(),
  notes: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const issueCertificateSchema = z.object({
  enrollmentId: uuidSchema,
});

export const progressFilterSchema = paginationSchema.extend({
  batchId: z.string().optional().default("all"),
  eligibility: z.enum(["all", "eligible", "certified", "in_progress"]).optional().default("all"),
});

/** Deterministic certification eligibility rule: Attendance >= 75%, Modules 100% (if any), Avg Score >= 50%. */
export function evaluateCertificationEligibility(metrics: {
  enrollmentStatus: string;
  attendancePct: number;
  totalModules: number;
  moduleCompletionPct: number;
  assessmentAvgPct: number;
}): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];

  if (metrics.enrollmentStatus === "cancelled" || metrics.enrollmentStatus === "dropped") {
    reasons.push(`Enrollment is ${metrics.enrollmentStatus}`);
  }
  if (metrics.attendancePct < 75) {
    reasons.push(`Attendance ${metrics.attendancePct}% < 75%`);
  }
  if (metrics.totalModules > 0 && metrics.moduleCompletionPct < 100) {
    reasons.push(`Modules ${metrics.moduleCompletionPct}% < 100%`);
  }
  if (metrics.assessmentAvgPct < 50) {
    reasons.push(`Assessment avg ${metrics.assessmentAvgPct}% < 50%`);
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export type ToggleModuleProgressInput = z.input<typeof toggleModuleProgressSchema>;
export type ProgressFilterInput = z.infer<typeof progressFilterSchema>;
