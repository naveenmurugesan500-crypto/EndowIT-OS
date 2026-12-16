import { z } from "zod";
import { indianPhoneSchema, paginationSchema, uuidSchema } from "@/lib/validations/common";

export const inviteUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  phone: indianPhoneSchema.nullable().optional().or(z.literal("")),
  roleId: uuidSchema,
  temporaryPassword: z
    .string()
    .min(8, "Initial password must be at least 8 characters")
    .max(72),
});

export const updateUserSchema = z.object({
  userId: uuidSchema,
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  phone: indianPhoneSchema.nullable().optional().or(z.literal("")),
  roleId: uuidSchema,
  isActive: z.boolean(),
});

export const toggleRolePermissionSchema = z.object({
  roleId: uuidSchema,
  permissionId: uuidSchema,
  enabled: z.boolean(),
});

export const userFilterSchema = paginationSchema.extend({
  roleId: z.string().optional().default("all"),
  status: z.enum(["all", "active", "inactive"]).optional().default("all"),
});

export const auditFilterSchema = paginationSchema.extend({
  module: z.string().trim().optional().default("all"),
});

export type InviteUserInput = z.infer<typeof inviteUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type ToggleRolePermissionInput = z.infer<typeof toggleRolePermissionSchema>;
export type UserFilterInput = z.infer<typeof userFilterSchema>;
export type AuditFilterInput = z.infer<typeof auditFilterSchema>;
