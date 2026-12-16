import { describe, expect, it } from "vitest";
import {
  auditFilterSchema,
  inviteUserSchema,
  toggleRolePermissionSchema,
  updateUserSchema,
  userFilterSchema,
} from "@/modules/users/schemas";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("User & RBAC validation schemas", () => {
  it("validates staff invite payload with Indian phone and strong password", () => {
    const valid = inviteUserSchema.safeParse({
      fullName: "Ananya Rao",
      email: "Ananya@EndowIT.in",
      phone: "9876543210",
      roleId: VALID_UUID,
      temporaryPassword: "TempPassword123",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("ananya@endowit.in");
    }

    const shortPwd = inviteUserSchema.safeParse({
      fullName: "Ananya Rao",
      email: "ananya@endowit.in",
      roleId: VALID_UUID,
      temporaryPassword: "123",
    });
    expect(shortPwd.success).toBe(false);
  });

  it("validates user update and role permission toggle payloads", () => {
    expect(
      updateUserSchema.safeParse({
        userId: VALID_UUID,
        fullName: "Ananya Rao",
        phone: "",
        roleId: VALID_UUID,
        isActive: false,
      }).success
    ).toBe(true);

    expect(
      toggleRolePermissionSchema.safeParse({
        roleId: VALID_UUID,
        permissionId: VALID_UUID,
        enabled: true,
      }).success
    ).toBe(true);
  });

  it("applies default filters for user list and audit logs", () => {
    expect(userFilterSchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      search: "",
      roleId: "all",
      status: "all",
    });

    expect(auditFilterSchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      search: "",
      module: "all",
    });
  });
});
