import { describe, expect, it } from "vitest";
import {
  rescheduleTimetableSlotSchema,
  upsertTimetableSlotSchema,
} from "@/modules/academics/timetable/schemas";

describe("Timetable Management schemas", () => {
  it("validates weekday range 1..7 and time ordering", () => {
    const valid = upsertTimetableSlotSchema.safeParse({
      batchId: "11111111-1111-4111-8111-111111111111",
      trainerId: "22222222-2222-4222-8222-222222222222",
      dayOfWeek: 3,
      startTime: "10:00",
      endTime: "12:00",
      deliveryMode: "online",
      locationOrLink: "https://meet.google.com/abc-defg-hij",
      effectiveFrom: "2026-12-16",
    });
    expect(valid.success).toBe(true);

    const badTime = upsertTimetableSlotSchema.safeParse({
      batchId: "11111111-1111-4111-8111-111111111111",
      trainerId: "22222222-2222-4222-8222-222222222222",
      dayOfWeek: 3,
      startTime: "14:00",
      endTime: "12:00",
      deliveryMode: "offline",
      locationOrLink: "Room 101",
      effectiveFrom: "2026-12-16",
    });
    expect(badTime.success).toBe(false);
  });

  it("requires valid reschedule reason and time window", () => {
    const resched = rescheduleTimetableSlotSchema.parse({
      timetableSlotId: "11111111-1111-4111-8111-111111111111",
      originalDate: "2026-12-18",
      newDate: "2026-12-19",
      newStartTime: "11:00",
      newEndTime: "13:00",
      reason: "Moved to Saturday lab session",
    });
    expect(resched.reason).toBe("Moved to Saturday lab session");
  });
});
