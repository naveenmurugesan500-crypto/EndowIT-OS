import { describe, expect, it } from "vitest";
import {
  ALLOWED_STUDENT_DOC_MIME_TYPES,
  MAX_STUDENT_DOC_BYTES,
  createStudentSchema,
  sanitizeStorageFilename,
  studentDocumentMetaSchema,
} from "@/modules/academics/students/schemas";

describe("Student Management schemas & storage safety", () => {
  it("validates student registration with Indian mobile number and optional qualification", () => {
    const parsed = createStudentSchema.parse({
      fullName: "Rohan Verma",
      phone: "9876543210",
      email: "Rohan@Example.com",
      city: "Bengaluru",
      highestQualification: "B.Tech CSE",
      passingYear: 2024,
      status: "active",
    });

    expect(parsed.email).toBe("rohan@example.com");
    expect(parsed.passingYear).toBe(2024);
  });

  it("rejects invalid phone numbers and invalid document metadata", () => {
    const badStudent = createStudentSchema.safeParse({
      fullName: "Test User",
      phone: "12345",
    });
    expect(badStudent.success).toBe(false);

    const badDoc = studentDocumentMetaSchema.safeParse({
      studentId: "bad-uuid",
      documentType: "id_proof",
      title: "A",
    });
    expect(badDoc.success).toBe(false);
  });

  it("sanitizes storage filenames against path traversal and enforces 10 MB private bucket limits", () => {
    expect(sanitizeStorageFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeStorageFilename("C:\\Users\\test\\Mark sheet (final).pdf")).toBe(
      "Mark_sheet__final_.pdf"
    );
    expect(MAX_STUDENT_DOC_BYTES).toBe(10 * 1024 * 1024);
    expect(ALLOWED_STUDENT_DOC_MIME_TYPES).toContain("application/pdf");
  });
});
