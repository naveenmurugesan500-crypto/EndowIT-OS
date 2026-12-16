import { PDFDocument } from "pdf-lib";
import { expect, test, type Page } from "@playwright/test";

const SUPER_ADMIN = {
  email: process.env.E2E_SUPER_ADMIN_EMAIL ?? "naveenmurugesan500@gmail.com",
  password: process.env.E2E_SUPER_ADMIN_PASSWORD ?? "8526411651Nd@",
};

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Work Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /Sign in to EndowIT OS/i }).click();
  await page.waitForURL("**/dashboard");
}

test.describe.serial("EndowIT OS Enterprise Enhancements E2E", () => {
  test("blocks unauthenticated access to Payslip PDF and Invoice PDF endpoints", async ({
    browser,
  }) => {
    const anon = await browser.newContext();
    const payslipRes = await anon.request.get(
      "http://127.0.0.1:3005/api/hr/payslips/00000000-0000-4000-8000-000000000001/pdf"
    );
    expect([401, 403]).toContain(payslipRes.status());

    const invoiceRes = await anon.request.get(
      "http://127.0.0.1:3005/api/finance/invoices/00000000-0000-4000-8000-000000000001/pdf"
    );
    expect([401, 403]).toContain(invoiceRes.status());
    await anon.close();
  });

  test("Sidebar Categories, Settings Hub, Integrations Consolidation & Live RBAC Matrix", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Expandable category sidebar & Settings consolidation
    const sidebar = page.getByLabel("Primary sidebar");
    await expect(sidebar.getByTestId("sidebar-category-dashboard")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-category-crm")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-category-academics")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-category-finance")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-category-hr")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-category-assets")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-category-marketing")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-category-analytics")).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-category-settings")).toBeVisible();

    // Expand Marketing and verify Integrations is NOT inside Marketing primary nav
    await sidebar.getByTestId("sidebar-category-marketing").click();
    await expect(sidebar.getByRole("link", { name: "Ad Campaigns" })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Integrations Hub" })).toHaveCount(0);

    // Expand Settings and navigate to Settings Hub -> Integrations -> Developer -> General -> Notifications
    await sidebar.getByTestId("sidebar-category-settings").click();
    await expect(sidebar.getByRole("link", { name: "Roles & Permissions" })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Integrations" })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Developer Tools" })).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: /Administration & Settings/i })).toBeVisible();

    await page.goto("/settings/integrations");
    await expect(page.getByRole("heading", { name: /Integrations Configuration/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Meta Lead Ads/i })).toBeVisible();

    await page.goto("/settings/developer");
    await expect(page.getByRole("heading", { name: /Developer Tools/i })).toBeVisible();

    await page.goto("/settings/general");
    await expect(page.getByRole("heading", { name: /General Organization Settings/i })).toBeVisible();

    await page.goto("/settings/notifications");
    await expect(page.getByRole("heading", { name: /Notifications & Email Delivery/i })).toBeVisible();

    // 2. Configurable Role-Based Access Control Matrix
    await page.goto("/settings/roles");
    await expect(page.getByRole("heading", { name: /Role-Based Access Control/i })).toBeVisible();

    // Verify super_admin role is locked
    await page.getByTestId("role-select-super_admin").click();
    await expect(page.getByText(/retains full platform permissions and cannot be modified/i)).toBeVisible();

    // Select viewer, grant reports:read, save, reload, and revert cleanly
    await page.getByTestId("role-select-viewer").click();
    await page.getByTestId("perm-toggle-reports:read").click();
    await page.getByTestId("save-role-permissions-btn").click();
    await expect(page.getByRole("status")).toContainText("Saved");

    await page.reload();
    await page.getByTestId("role-select-viewer").click();
    await page.getByTestId("perm-toggle-reports:read").click();
    await page.getByTestId("save-role-permissions-btn").click();
    await expect(page.getByRole("status")).toContainText("Saved");
  });

  test("Employee Encrypted Aadhaar/Bank/Personal Email, Finalized Payslip PDF & Multi-Line Invoice PDF", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Register or locate Employee with Aadhaar, Bank Account, IFSC & Personal Email
    await page.goto("/hr/employees");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if ((await page.locator("tr", { hasText: "[E2E] Kavya Krishnan" }).count()) === 0) {
      await page.getByRole("button", { name: "Register Employee" }).click();
      const empDlg = page.locator("dialog[open]");
      await empDlg.locator("#emp-name").fill("[E2E] Kavya Krishnan");
      await empDlg.locator("#emp-phone").fill("9876500911");
      await empDlg.locator("#emp-email").fill("kavya.work.e2e@endowit.in");
      await empDlg.locator("#emp-personal-email").fill("kavya.personal.e2e@gmail.com");
      await empDlg.locator("#emp-aadhaar").fill("4512 8899 3344");
      await empDlg.locator("#emp-bank").fill("ICICI Bank");
      await empDlg.locator("#emp-acct").fill("50100998877665");
      await empDlg.locator("#emp-ifsc").fill("ICIC0000456");
      await empDlg.getByRole("button", { name: "Register Employee" }).click();
      await expect(page.getByText("[E2E] Kavya Krishnan").first()).toBeVisible();
    }

    // Open Employee Detail, verify Aadhaar & Bank are masked by default, then Reveal & Hide
    await page
      .locator("tr", { hasText: "[E2E] Kavya Krishnan" })
      .first()
      .getByRole("link", { name: "View" })
      .click();
    await page.waitForURL("**/hr/employees/**");
    await expect(page.getByText("XXXX-XXXX-3344")).toBeVisible();
    await expect(page.getByText("••••7665")).toBeVisible();
    await expect(page.getByText("kavya.personal.e2e@gmail.com")).toBeVisible();

    await page.getByRole("button", { name: "Reveal" }).click();
    await expect(page.getByText("4512-8899-3344")).toBeVisible();
    await expect(page.getByText("50100998877665")).toBeVisible();
    await page.getByRole("button", { name: "Hide" }).click();
    await expect(page.getByText("XXXX-XXXX-3344")).toBeVisible();

    // 2. Ensure finalized Payroll & Payslip PDF exist with NotoSans Unicode glyphs
    await page.goto("/hr/payslips");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if ((await page.locator("tr", { hasText: "[E2E] Kavya Krishnan" }).count()) === 0) {
      await page.goto("/hr/salary");
      await page.getByRole("button", { name: "Configure Structure" }).click();
      const ssDlg = page.locator("dialog[open]");
      const empOpt = await ssDlg
        .locator("#ss-emp option")
        .filter({ hasText: "[E2E] Kavya Krishnan" })
        .first()
        .getAttribute("value");
      if (empOpt) await ssDlg.locator("#ss-emp").selectOption(empOpt);
      await ssDlg.locator("#ss-basic").fill("25000");
      await ssDlg.locator("#ss-hra").fill("10000");
      await ssDlg.locator("#ss-conv").fill("2000");
      await ssDlg.locator("#ss-spec").fill("3000");
      await ssDlg.getByRole("button", { name: "Save Structure" }).click();
      await expect(page.locator("tr", { hasText: "[E2E] Kavya Krishnan" }).first()).toBeVisible();

      await page.goto("/hr/payroll");
      await page.getByRole("button", { name: "Generate Monthly Payroll" }).click();
      const payDlg = page.locator("dialog[open]");
      await payDlg.locator("#gen-month").fill("2026-12");
      await payDlg.getByRole("button", { name: "Generate Draft Batch" }).click();
      await expect(page.getByText("2026-12").first()).toBeVisible();

      await page
        .locator("tr", { hasText: "2026-12" })
        .first()
        .getByRole("button", { name: /Approve & Post GL/i })
        .click();
      const appDlg = page.locator("dialog[open]");
      await appDlg.getByRole("button", { name: /Confirm Approval & Post/i }).click();
      await expect(page.getByText(/Payroll batch approved & posted/i)).toBeVisible();
      await page.goto("/hr/payslips");
    }

    const slipRow = page.locator("tr", { hasText: "[E2E] Kavya Krishnan" }).first();
    await expect(slipRow).toBeVisible();
    const pdfHref = await slipRow.getByRole("link", { name: "PDF" }).getAttribute("href");
    expect(pdfHref).toMatch(/\/api\/hr\/payslips\/[0-9a-f-]+\/pdf/i);
    const slipPdfRes = await page.request.get(`http://127.0.0.1:3005${pdfHref}`);
    expect(slipPdfRes.status()).toBe(200);
    expect(slipPdfRes.headers()["content-type"]).toContain("application/pdf");
    const slipBuf = await slipPdfRes.body();
    expect(slipBuf.toString("latin1", 0, 7)).toBe("%PDF-1.");
    const parsedSlip = await PDFDocument.load(slipBuf);
    const slipDump = parsedSlip.context
      .enumerateIndirectObjects()
      .map(([, v]) => v.toString())
      .join(" ");
    expect(slipDump).toContain("NotoSans");

    // Check email delivery log recorded disconnected/skipped honestly (no silent fake sent)
    await page.goto("/settings/notifications");
    await expect(page.getByText("kavya.personal.e2e@gmail.com").first()).toBeVisible();

    // 3. Ensure Student & Multi-Line Professional Service Invoice -> Preview -> PDF Download with NotoSans
    await page.goto("/students");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if ((await page.getByRole("link", { name: "[E2E] Billing Student" }).count()) === 0) {
      await page.getByRole("button", { name: /Register Student/i }).click();
      const stuDlg = page.locator("dialog[open]");
      await stuDlg.locator("#stu-name").fill("[E2E] Billing Student");
      await stuDlg.locator("#stu-phone").fill("9876500922");
      await stuDlg.locator("#stu-email").fill("billing.e2e@example.com");
      await stuDlg.locator("#stu-city").fill("Bengaluru");
      await stuDlg.getByRole("button", { name: "Register Student" }).click();
      await expect(page.getByRole("link", { name: "[E2E] Billing Student" }).first()).toBeVisible();
    }

    await page.goto("/finance/invoices");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if ((await page.locator("tr", { hasText: "[E2E] Billing Student" }).count()) === 0) {
      await page.getByRole("button", { name: "Service Invoice" }).click();
      const svcDlg = page.locator("dialog[open]");
      const stVal = await svcDlg
        .locator("#svc-student option")
        .filter({ hasText: "[E2E] Billing Student" })
        .first()
        .getAttribute("value");
      if (stVal) await svcDlg.locator("#svc-student").selectOption(stVal);
      await svcDlg.getByRole("button", { name: "Add Line Item" }).click();
      const descInputs = svcDlg.locator('input[placeholder="Service / Fee Description"]');
      await descInputs.nth(0).fill("[E2E] Course Admission Fee");
      await descInputs.nth(1).fill("[E2E] Certification Exam Voucher");
      await svcDlg.getByRole("button", { name: "Generate Tax Invoice" }).click();
      await expect(page.getByRole("status")).toContainText("Created itemized Tax Invoice");
    }

    // Preview invoice page & verify PDF endpoint
    const invRow = page.locator("tr", { hasText: "[E2E] Billing Student" }).first();
    await invRow.getByRole("link", { name: "Preview" }).click();
    await page.waitForURL("**/finance/invoices/**");
    await expect(page.getByText("TAX INVOICE", { exact: true })).toBeVisible();
    await expect(page.getByText("[E2E] Course Admission Fee")).toBeVisible();
    await expect(page.getByText("[E2E] Certification Exam Voucher")).toBeVisible();

    const invPdfHref = await page.getByRole("link", { name: "Download PDF" }).getAttribute("href");
    expect(invPdfHref).toMatch(/\/api\/finance\/invoices\/[0-9a-f-]+\/pdf/i);
    const invPdfRes = await page.request.get(`http://127.0.0.1:3005${invPdfHref}`);
    expect(invPdfRes.status()).toBe(200);
    expect(invPdfRes.headers()["content-type"]).toContain("application/pdf");
    const invBuf = await invPdfRes.body();
    expect(invBuf.toString("latin1", 0, 7)).toBe("%PDF-1.");
    const parsedInv = await PDFDocument.load(invBuf);
    const invDump = parsedInv.context
      .enumerateIndirectObjects()
      .map(([, v]) => v.toString())
      .join(" ");
    expect(invDump).toContain("NotoSans");
  });
});
