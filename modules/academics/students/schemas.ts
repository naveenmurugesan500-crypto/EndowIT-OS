import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import { indianPhoneSchema, isoDateSchema, paginationSchema, uuidSchema } from "@/lib/validations/common";

const optionalText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null));

const optionalEmail = z
  .string()
  .trim()
  .max(160)
  .nullable()
  .optional()
  .refine((val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
    message: "Enter a valid email address",
  })
  .transform((val) => (val && val.length > 0 ? val.toLowerCase() : null));

const optionalPhone = z
  .string()
  .trim()
  .max(20)
  .nullable()
  .optional()
  .refine((val) => !val || /^\+91[6-9]\d{9}$/.test(normalizeIndianPhone(val) ?? ""), {
    message: "Enter a valid 10-digit Indian mobile number",
  })
  .transform((val) => (val && val.length > 0 ? val : null));

const optionalIsoDate = isoDateSchema
  .nullable()
  .optional()
  .or(z.literal(""))
  .transform((val) => (val && val.length > 0 ? val : null));

export const ALLOWED_STUDENT_DOC_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_STUDENT_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

export const studentStatusEnum = z.enum(["active", "on_hold", "completed", "dropped"]);
export const studentGenderEnum = z.enum(["male", "female", "other", "prefer_not_to_say"]);
export const documentTypeEnum = z.enum([
  "id_proof",
  "marksheet",
  "resume",
  "photo",
  "offer_letter",
  "other",
]);

export const createStudentSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(150),
  phone: indianPhoneSchema,
  email: optionalEmail,
  alternatePhone: optionalPhone,
  dateOfBirth: optionalIsoDate,
  gender: studentGenderEnum.nullable().optional().or(z.literal("")).transform((v) => (v ? v : null)),
  guardianName: optionalText(150),
  guardianPhone: optionalPhone,
  address: optionalText(500),
  city: optionalText(100),
  highestQualification: optionalText(150),
  educationInstitution: optionalText(200),
  passingYear: z
    .union([z.coerce.number().int().min(1970).max(2040), z.literal(""), z.null()])
    .optional()
    .transform((val) => (typeof val === "number" && !Number.isNaN(val) ? val : null)),
  branchId: uuidSchema.nullable().optional().or(z.literal("")).transform((v) => (v ? v : null)),
  leadId: uuidSchema.nullable().optional().or(z.literal("")).transform((v) => (v ? v : null)),
  status: studentStatusEnum.default("active"),
  notes: optionalText(2000),
});

export const updateStudentSchema = createStudentSchema.extend({
  studentId: uuidSchema,
});

export const studentFilterSchema = paginationSchema.extend({
  status: z.string().optional().default("all"),
  branchId: z.string().optional().default("all"),
});

export const addStudentNoteSchema = z.object({
  studentId: uuidSchema,
  summary: z.string().trim().min(2, "Note cannot be empty").max(1000),
});

export const studentDocumentMetaSchema = z.object({
  studentId: uuidSchema,
  documentType: documentTypeEnum,
  title: z.string().trim().min(2, "Document title is required").max(150),
});

/** Sanitize user-supplied filenames before constructing `<studentId>/<uuid>-<name>` paths. */
export function sanitizeStorageFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "document";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return cleaned.slice(0, 80) || "document";
}

export type CreateStudentInput = z.input<typeof createStudentSchema>;
export type UpdateStudentInput = z.input<typeof updateStudentSchema>;
export type StudentFilterInput = z.infer<typeof studentFilterSchema>;
