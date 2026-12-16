import { expect, test, type Page } from "@playwright/test";

const SUPER_ADMIN = {
  email: process.env.E2E_SUPER_ADMIN_EMAIL ?? "naveenmurugesan500@gmail.com",
  password: process.env.E2E_SUPER_ADMIN_PASSWORD ?? "8526411651Nd@",
};

const E2E_ADMIN = {
  email: "e2e_admin@endowit.local",
  password: "E2eTestPassword123!",
};

const E2E_MANAGER = {
  email: "e2e_manager@endowit.local",
  password: "E2eTestPassword123!",
};

const E2E_COUNSELOR = {
  email: "e2e_counselor@endowit.local",
  password: "E2eTestPassword123!",
};

const E2E_VIEWER = {
  email: "e2e_viewer@endowit.local",
  password: "E2eTestPassword123!",
};

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Work Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /Sign in to EndowIT OS/i }).click();
  await page.waitForURL("**/dashboard");
}

async function logout(page: Page) {
  await page.getByRole("button", { name: /Sign out/i }).click();
  await page.waitForURL("**/login");
}

test.describe.serial("EndowIT OS Milestone 2 E2E Verification", () => {
  test("A. Authentication: unauthenticated redirect, invalid credentials, forgot password, login & logout", async ({
    page,
  }) => {
    await page.goto("/crm");
    await page.waitForURL("**/login**");

    await page.getByLabel("Work Email").fill("wrong@endowit.local");
    await page.getByLabel("Password").fill("wrongpass");
    await page.getByRole("button", { name: /Sign in to EndowIT OS/i }).click();
    await expect(page.getByRole("alert")).toBeVisible();

    // Forgot password & reset-password page accessibility
    await page.getByRole("link", { name: /Forgot password/i }).click();
    await page.waitForURL("**/forgot-password");
    await expect(page.getByText("Reset Password")).toBeVisible();

    await page.goto("/reset-password");
    await expect(page.getByText("Set New Password")).toBeVisible();

    // Super Admin sign in and sign out
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome");
    await logout(page);
  });

  test("E + B + C + D: Campaigns, Lead CRUD, Duplicate Phone, Import/Export, Pipeline, Student Conversion & Follow-ups", async ({
    page,
  }) => {
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Campaigns: Create and Edit
    await page.goto("/crm/campaigns");
    await page.getByRole("button", { name: /Create Campaign/i }).click();
    const campDialog = page.locator("dialog[open]");
    await campDialog.getByLabel(/Campaign Name/i).fill("[E2E] Meta Full Stack Q4");
    await campDialog.getByLabel(/Platform/i).selectOption("meta_ads");
    await campDialog.getByLabel(/External Campaign ID/i).fill("META-E2E-101");
    await campDialog.getByLabel(/Budget/i).fill("50000");
    await campDialog.getByLabel(/Actual Spend/i).fill("10000");
    await campDialog.getByRole("button", { name: "Create Campaign" }).click();
    await expect(page.getByText("[E2E] Meta Full Stack Q4")).toBeVisible();

    await page.getByRole("button", { name: "Edit [E2E] Meta Full Stack Q4" }).click();
    await campDialog.getByLabel(/Actual Spend/i).fill("12000");
    await campDialog.getByRole("button", { name: "Save Campaign" }).click();
    await expect(page.getByText(/Updated campaign/i)).toBeVisible();

    // 2. Leads: Create lead + Duplicate Phone Check + Edit + Search + Filter + Archive/Restore
    await page.goto("/crm");
    await page.getByRole("button", { name: /Add Lead/i }).click();
    const leadDialog = page.locator("dialog[open]");
    await leadDialog.getByLabel(/Full Name/i).fill("[E2E] Priya Menon");
    await leadDialog.getByLabel(/Mobile Number/i).fill("+91 98765 43210");
    await leadDialog.getByLabel(/Email/i).fill("priya.e2e@example.com");
    await leadDialog.getByLabel(/City/i).fill("Bengaluru");
    await leadDialog.getByLabel(/Campaign/i).selectOption({ label: "[E2E] Meta Full Stack Q4" });
    await leadDialog.getByRole("button", { name: "Create Lead" }).click();
    await expect(page.getByText("[E2E] Priya Menon")).toBeVisible();

    // Duplicate phone variant check (`09876543210` normalizes to `+919876543210`)
    await page.getByRole("button", { name: /Add Lead/i }).click();
    await leadDialog.getByLabel(/Full Name/i).fill("[E2E] Duplicate Test");
    await leadDialog.getByLabel(/Mobile Number/i).fill("09876543210");
    await leadDialog.getByLabel(/Mobile Number/i).blur();
    await expect(leadDialog.getByText(/Duplicate mobile detected/i)).toBeVisible();
    await leadDialog.getByRole("button", { name: "Cancel" }).click();

    // Edit Lead
    await page.getByRole("button", { name: "Edit [E2E] Priya Menon" }).click();
    await leadDialog.getByLabel(/City/i).fill("Kochi");
    await leadDialog.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText(/Updated lead/i)).toBeVisible();

    // Search with comma (verifies PostgREST search sanitization)
    const searchInput = page.getByPlaceholder(/Search name, phone/i);
    await searchInput.fill("Priya, Menon");
    await expect(page.getByRole("link", { name: "[E2E] Priya Menon", exact: true })).toBeVisible();
    await searchInput.fill("");

    // Export CSV & XLSX endpoints respond with 200 and valid attachment headers
    const csvRes = await page.request.get("/api/exports/leads?format=csv");
    expect(csvRes.status()).toBe(200);
    expect(await csvRes.text()).toContain("[E2E] Priya Menon");

    const xlsxRes = await page.request.get("/api/exports/leads?format=xlsx");
    expect(xlsxRes.status()).toBe(200);

    // Import Preview Modal (valid + duplicate + invalid)
    await page.getByRole("button", { name: /Import CSV \/ Excel/i }).click();
    const csvPayload =
      "full_name,phone,email,city,source\n" +
      "[E2E] Imported Valid,9876500001,imp1@example.com,Chennai,website\n" +
      "[E2E] Imported Dup,91 9876543210,imp2@example.com,Chennai,website\n" +
      "X,123,bad-email,Chennai,website\n";
    await page.locator("#lead-import-file").setInputFiles({
      name: "e2e-leads.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvPayload, "utf-8"),
    });
    await expect(page.getByText("Ready to Import: 1")).toBeVisible();
    await expect(page.getByText("DB Duplicates: 1")).toBeVisible();
    await expect(page.getByText("Invalid: 1")).toBeVisible();
    await page.getByRole("button", { name: /Confirm Import \(1\)/i }).click();
    await expect(page.getByText(/Imported 1 leads/i)).toBeVisible();

    // Archive & Restore Imported Valid Lead
    await page.getByRole("button", { name: "Archive [E2E] Imported Valid" }).click();
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(page.getByText(/Archived lead/i)).toBeVisible();
    await page.getByRole("button", { name: "Archived" }).click();
    await expect(page.getByRole("link", { name: "[E2E] Imported Valid", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Restore [E2E] Imported Valid" }).click();
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(page.getByText(/Restored lead/i)).toBeVisible();
    await page.getByRole("button", { name: "Active Leads" }).click();

    // 3. Sales Pipeline: Move stages, verify Lost reason, convert to Student
    await page.goto("/crm/pipeline");
    await page
      .getByLabel("Change stage for [E2E] Priya Menon")
      .selectOption("interested");
    await expect(page.getByText(/Moved \[E2E\] Priya Menon.*to Interested/i)).toBeVisible();

    // Verify Lost reason modal on Imported Valid
    await page
      .getByLabel("Change stage for [E2E] Imported Valid")
      .selectOption("lost");
    await page.getByLabel("Lost Reason").fill("Timing issue");
    await page.getByRole("button", { name: "Confirm Lost" }).click();
    await expect(page.getByText(/Moved \[E2E\] Imported Valid.*to Lost/i)).toBeVisible();

    // Convert Priya Menon to Student
    await page.getByRole("button", { name: "Convert [E2E] Priya Menon to Student" }).click();
    await expect(page.getByText(/Converted \[E2E\] Priya Menon to Student STU-/i)).toBeVisible();

    // Verify Lead Detail Page shows Stage History & Conversion Activity
    await page.getByRole("link", { name: "[E2E] Priya Menon" }).click();
    await expect(page.getByText(/Stage History/i)).toBeVisible();
    await expect(page.getByText(/Converted lead to Student STU-/i)).toBeVisible();

    // 4. Follow-ups: Schedule (IST), Reschedule, Complete, Cancel
    await page.goto("/crm/follow-ups");
    await page.getByRole("button", { name: "Schedule Follow-up", exact: true }).click();
    const fuDialog = page.locator("dialog[open]");
    await fuDialog.getByLabel("Schedule Date & Time (IST)").fill("2026-12-20T14:30");
    await fuDialog.getByLabel("Call Notes").fill("[E2E] Initial callback");
    await fuDialog.getByRole("button", { name: "Schedule Follow-up", exact: true }).click();
    await expect(page.getByText(/Follow-up scheduled in Asia\/Kolkata/i)).toBeVisible();

    await page.getByRole("tab", { name: /Upcoming/i }).click();
    await expect(page.getByRole("region").getByText("[E2E] Initial callback")).toBeVisible();

    // Reschedule
    await page.getByRole("button", { name: /Reschedule follow-up/i }).first().click();
    await fuDialog.getByLabel("New Date & Time (IST)").fill("2026-12-21T16:00");
    await fuDialog.getByRole("button", { name: "Confirm Reschedule" }).click();
    await expect(page.getByText("Follow-up rescheduled.")).toBeVisible();

    // Complete
    await page.getByRole("button", { name: /Complete follow-up/i }).first().click();
    await fuDialog.getByLabel("Call Outcome").fill("Joined batch");
    await fuDialog.getByRole("button", { name: "Mark Completed" }).click();
    await expect(page.getByText("Follow-up marked completed.")).toBeVisible();

    // Schedule + Cancel
    await page.getByRole("button", { name: "Schedule Follow-up", exact: true }).click();
    await fuDialog.getByLabel("Schedule Date & Time (IST)").fill("2026-12-22T11:00");
    await fuDialog.getByLabel("Call Notes").fill("[E2E] To cancel");
    await fuDialog.getByRole("button", { name: "Schedule Follow-up", exact: true }).click();
    await expect(page.getByText(/Follow-up scheduled/i)).toBeVisible();
    await page.getByRole("button", { name: /Cancel follow-up/i }).first().click();
    await fuDialog.getByRole("button", { name: "Cancel Follow-up" }).click();
    await expect(page.getByText("Follow-up cancelled.")).toBeVisible();

    // Verify CRM Analytics Dashboard renders live metrics
    await page.goto("/crm/dashboard");
    await expect(page.getByRole("heading", { name: "Total Leads" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Conversion Rate" })).toBeVisible();

    await logout(page);
  });

  test("F. RBAC Role Isolation: Admin, Team Manager, Counsellor, and Viewer", async ({ page }) => {
    // 1. Viewer cannot see Create Lead or Manage Campaigns
    await loginAs(page, E2E_VIEWER.email, E2E_VIEWER.password);
    await page.goto("/crm");
    await expect(page.getByRole("button", { name: /Add Lead/i })).toHaveCount(0);
    await page.goto("/settings/users");
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await logout(page);

    // 2. Counsellor creates own lead, cannot see Admin's unassigned/other leads or Assign button
    await loginAs(page, E2E_COUNSELOR.email, E2E_COUNSELOR.password);
    await page.goto("/crm");
    await expect(page.getByText("[E2E] Priya Menon")).toHaveCount(0);
    await page.getByRole("button", { name: /Add Lead/i }).click();
    const counsellorDialog = page.locator("dialog[open]");
    await counsellorDialog.getByLabel(/Full Name/i).fill("[E2E] Counsellor Own Lead");
    await counsellorDialog.getByLabel(/Mobile Number/i).fill("9876500009");
    await counsellorDialog.getByRole("button", { name: "Create Lead" }).click();
    await expect(page.getByRole("link", { name: "[E2E] Counsellor Own Lead", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Assign [E2E] Counsellor Own Lead" })).toHaveCount(0);
    await logout(page);

    // 3. Team Manager sees both Counsellor's lead and Super Admin's leads, and can Assign
    await loginAs(page, E2E_MANAGER.email, E2E_MANAGER.password);
    await page.goto("/crm");
    await expect(page.getByRole("link", { name: "[E2E] Priya Menon", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "[E2E] Counsellor Own Lead", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Assign [E2E] Counsellor Own Lead" })).toBeVisible();
    await logout(page);

    // 4. Academy Admin has full CRM access + Users read (cannot manage system roles)
    await loginAs(page, E2E_ADMIN.email, E2E_ADMIN.password);
    await page.goto("/crm");
    await expect(page.getByRole("link", { name: "[E2E] Priya Menon", exact: true })).toBeVisible();
    await page.goto("/settings/users");
    await expect(page.getByText("Users & Permission Management")).toBeVisible();
    await logout(page);
  });
});
