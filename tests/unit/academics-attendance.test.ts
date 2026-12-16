import { describe, expect, it } from "vitest";
import {
  bulkAttendanceSchema,
  correctAttendanceSchema,
  createClassSessionSchema,
} from "@/modules/academics/attendance/schemas";

describe("Attendance Management schemas", () => {
  it("validates class session creation and time order", () => {
    const ok = createClassSessionSchema.safeParse({
      batchId: "11111111-1111-4111-8111-111111111111",
      sessionDate: "2026-12-16",
      startTime: "10:00",
      endTime: "12:00",
      topic: "TypeScript Generics",
      deliveryMode: "hybrid",
    });
    expect(ok.success).toBe(true);

    const badTime = createClassSessionSchema.safeParse({
      batchId: "11111111-1111-4111-8111-111111111111",
      sessionDate: "2026-12-16",
      startTime: "14:00",
      endTime: "12:00",
      topic: "Bad Time Range",
    });
    expect(badTime.success).toBe(false);
  });

  it("supports Present / Absent / Late / Leave statuses and requires non-empty correction reason", () => {
    const bulk = bulkAttendanceSchema.parse({
      sessionId: "11111111-1111-4111-8111-111111111111",
      entries: [
        { enrollmentId: "22222222-2222-4222-8222-222222222222", status: "leave", remarks: "Sick" },
      ],
    });
    expect(bulk.entries[0]?.status).toBe("leave");

    const badCorrection = correctAttendanceSchema.safeParse({
      attendanceId: "33333333-3333-4333-8333-333333333333",
      newStatus: "late",
      reason: "no",
    });
    expect(badCorrection.success).toBe(false);
  });
});
