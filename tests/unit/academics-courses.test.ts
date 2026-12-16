import { describe, expect, it } from "vitest";
import {
  courseFilterSchema,
  createCourseSchema,
  updateCourseSchema,
  upsertCourseModuleSchema,
} from "@/modules/academics/courses/schemas";

describe("Course Management schemas", () => {
  it("normalizes course codes to uppercase and validates INR pricing & delivery mode", () => {
    const parsed = createCourseSchema.parse({
      code: "fswd-101",
      title: "Full Stack Web Development",
      category: "it_development",
      durationWeeks: 16,
      baseFeeInr: 45000,
      deliveryMode: "hybrid",
      description: "Covers TypeScript, Next.js, and PostgreSQL",
      syllabusSummary: "12 modules with live capstone",
      syllabusUrl: "",
      isActive: true,
    });

    expect(parsed.code).toBe("FSWD-101");
    expect(parsed.baseFeeInr).toBe(45000);
    expect(parsed.deliveryMode).toBe("hybrid");
    expect(parsed.syllabusUrl).toBeNull();
  });

  it("rejects invalid course codes, negative fees, and invalid syllabus URLs", () => {
    const bad = createCourseSchema.safeParse({
      code: "BAD CODE!",
      title: "A",
      category: "it_development",
      durationWeeks: 0,
      baseFeeInr: -500,
      deliveryMode: "online",
      syllabusUrl: "not-a-url",
    });

    expect(bad.success).toBe(false);
  });

  it("validates course module upsert payloads and update UUID", () => {
    const mod = upsertCourseModuleSchema.parse({
      courseId: "11111111-1111-4111-8111-111111111111",
      moduleOrder: 1,
      title: "SQL & Relational Modeling",
      durationHours: 8,
      isActive: true,
    });
    expect(mod.moduleOrder).toBe(1);

    const upd = updateCourseSchema.safeParse({
      courseId: "not-a-uuid",
      code: "DM-201",
      title: "Digital Marketing Pro",
      category: "digital_marketing",
      durationWeeks: 12,
      baseFeeInr: 30000,
      deliveryMode: "offline",
    });
    expect(upd.success).toBe(false);
  });

  it("parses course list filters safely", () => {
    const filters = courseFilterSchema.parse({
      page: "2",
      pageSize: "10",
      search: "cloud",
      deliveryMode: "online",
      status: "active",
    });
    expect(filters.page).toBe(2);
    expect(filters.deliveryMode).toBe("online");
    expect(filters.status).toBe("active");
  });
});
