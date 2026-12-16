import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/utils/phone";

export const uuidSchema = z.string().uuid("Invalid identifier");

export const indianPhoneSchema = z
  .string()
  .trim()
  .refine((val) => /^\+91[6-9]\d{9}$/.test(normalizeIndianPhone(val) ?? ""), {
    message: "Enter a valid 10-digit Indian mobile number",
  });

export const inrAmountSchema = z.coerce
  .number()
  .finite("Amount must be a valid number")
  .min(0, "Amount cannot be negative")
  .max(999999999.99, "Amount exceeds maximum supported limit");

export const positiveInrAmountSchema = inrAmountSchema.refine((val) => val > 0, {
  message: "Amount must be greater than zero",
});

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
  search: z.string().trim().max(120).optional().default(""),
});

export type PaginationInput = z.infer<typeof paginationSchema>;
