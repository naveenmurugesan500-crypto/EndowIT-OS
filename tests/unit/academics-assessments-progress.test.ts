import { describe, expect, it } from "vitest";
import {
  createAssessmentSchema,
  recordMarksSchema,
} from "@/modules/academics/assessments/schemas";
import { evaluateCertificationEligibility } from "@/modules/academics/progress/schemas";

describe("Assessments & Student Progress validation", () => {
  it("validates passing marks <= max marks on assessment creation", () => {
    const valid = createAssessmentSchema.safeParse({
      batchId: "11111111-1111-4111-8111-111111111111",
      title: "SQL Capstone Evaluation",
      assessmentType: "practical",
      maxMarks: 100,
      passingMarks: 60,
    });
    expect(valid.success).toBe(true);

    const invalid = createAssessmentSchema.safeParse({
      batchId: "11111111-1111-4111-8111-111111111111",
      title: "Invalid Marks",
      assessmentType: "quiz",
      maxMarks: 50,
      passingMarks: 60,
    });
    expect(invalid.success).toBe(false);
  });

  it("validates bulk student marks recording payload", () => {
    const res = recordMarksSchema.safeParse({
      assessmentId: "11111111-1111-4111-8111-111111111111",
      entries: [
        {
          studentId: "22222222-2222-4222-8222-222222222222",
          enrollmentId: "33333333-3333-4333-8333-333333333333",
          marksObtained: 84.5,
          status: "graded",
          feedback: "Strong normalization design",
        },
      ],
    });
    expect(res.success).toBe(true);
  });

  it("evaluates certification eligibility strictly across attendance, modules, and marks", () => {
    const eligible = evaluateCertificationEligibility({
      enrollmentStatus: "active",
      attendancePct: 85,
      totalModules: 5,
      moduleCompletionPct: 100,
      assessmentAvgPct: 72,
    });
    expect(eligible.eligible).toBe(true);

    const lowAttendance = evaluateCertificationEligibility({
      enrollmentStatus: "active",
      attendancePct: 68,
      totalModules: 5,
      moduleCompletionPct: 100,
      assessmentAvgPct: 80,
    });
    expect(lowAttendance.eligible).toBe(false);
    expect(lowAttendance.reasons[0]).toContain("Attendance");

    const dropped = evaluateCertificationEligibility({
      enrollmentStatus: "dropped",
      attendancePct: 90,
      totalModules: 0,
      moduleCompletionPct: 0,
      assessmentAvgPct: 85,
    });
    expect(dropped.eligible).toBe(false);
  });
});
