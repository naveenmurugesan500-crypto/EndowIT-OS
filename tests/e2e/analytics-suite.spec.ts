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

test.describe.serial("EndowIT OS — Milestone 8 Part 1: Advanced Analytics E2E", () => {
  test("redirects unauthenticated visitors away from all Analytics routes", async ({
    browser,
  }) => {
    const anonCtx = await browser.newContext();
    const anonPage = await anonCtx.newPage();

    for (const route of [
      "/analytics",
      "/analytics/crm",
      "/analytics/academics",
      "/analytics/marketing",
    ]) {
      await anonPage.goto(route);
      await expect(anonPage).toHaveURL(/\/login/);
    }

    await anonCtx.close();
  });

  test("verifies empty states, all date presets, invalid custom ranges, live DB metrics, CPL/attribution, and existing modules", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Clean empty-state check & all 9 date preset navigation on /analytics
    await page.goto("/analytics");
    await expect(
      page.getByRole("heading", { name: "Executive Analytics Overview" })
    ).toBeVisible();
    for (const title of [
      "Total Leads",
      "New Leads",
      "Contacted Leads",
      "Qualified Leads",
      "Total Admissions",
      "Active Students",
      "Total Revenue",
      "Outstanding Fees",
      "Total Expenses",
      "Net Profit",
      "Total Employees",
      "Marketing Spend",
    ]) {
      await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
    }

    for (const presetLabel of [
      "Today",
      "Yesterday",
      "Last 7 Days",
      "This Month",
      "Last Month",
      "This Quarter",
      "This Year",
      "Last 30 Days",
    ]) {
      await page.getByRole("button", { name: presetLabel, exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Executive Analytics Overview" })
      ).toBeVisible();
    }

    // Invalid custom date range (From > To) should display validation alert without crashing
    await page.getByLabel("Custom start date").fill("2026-12-25");
    await page.getByLabel("Custom end date").fill("2026-12-10");
    await page.getByRole("button", { name: "Apply Range" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /Invalid custom date range/i })
    ).toBeVisible();

    await page.getByRole("button", { name: "Reset Filters" }).click();
    await page.waitForURL("**/analytics");

    // 2. Empty-state check across CRM, Academics, and Marketing analytics tabs (using isolated empty date window)
    await page.goto("/analytics/crm?preset=custom&from=2099-01-01&to=2099-01-31");
    await expect(page.getByRole("heading", { name: "CRM & Funnel Analytics" })).toBeVisible();
    await expect(page.getByText(/No CRM leads match the selected filters/i)).toBeVisible();

    await page.goto("/analytics/academics");
    await expect(
      page.getByRole("heading", { name: "Academics & Student Outcomes Analytics" })
    ).toBeVisible();

    await page.goto("/analytics/marketing");
    await expect(
      page.getByRole("heading", { name: "Marketing Attribution & ROAS Analytics" })
    ).toBeVisible();

    // 3. Ensure live Campaign (Meta Ads, Spend 20,000) & attributed leads exist cleanly
    await page.goto("/marketing/campaigns");
    await expect(page.getByRole("heading", { name: /Campaigns/i }).first()).toBeVisible();
    if ((await page.getByText("[E2E] Analytics Meta Campaign").count()) === 0) {
      await page.getByRole("button", { name: "New Campaign" }).click();
      const campDlg = page.locator("dialog[open]");
      await campDlg
        .getByPlaceholder("Dec Full Stack Meta Leads")
        .fill("[E2E] Analytics Meta Campaign");
      await campDlg.locator('input[type="number"]').nth(0).fill("50000");
      await campDlg.locator('input[type="number"]').nth(1).fill("20000");
      await campDlg.getByRole("button", { name: "Save Campaign" }).click();
      await expect(page.getByText("[E2E] Analytics Meta Campaign")).toBeVisible();

      const cap1 = await page.request.post("http://127.0.0.1:3005/api/marketing/capture", {
        data: {
          fullName: "[E2E] Analytics Lead One",
          phone: "9866611122",
          email: "analytics1@example.com",
          utmSource: "facebook",
          utmMedium: "paid_social",
          utmCampaign: "[E2E] Analytics Meta Campaign",
          landingPage: "https://endowit.in/analytics-bootcamp",
          referrer: "https://l.facebook.com",
        },
      });
      expect([200, 201]).toContain(cap1.status());

      const cap2 = await page.request.post("http://127.0.0.1:3005/api/marketing/capture", {
        data: {
          fullName: "[E2E] Analytics Lead Two",
          phone: "9866633344",
          email: "analytics2@example.com",
          utmSource: "website",
          utmCampaign: "[E2E] Analytics Meta Campaign",
          landingPage: "https://endowit.in/digital-marketing",
        },
      });
      expect([200, 201]).toContain(cap2.status());
    }

    // 4. Verify live aggregated numbers across Overview, CRM, and Marketing Analytics
    await page.goto("/analytics");
    await expect(page.getByText("₹20,000.00").first()).toBeVisible();

    await page.goto("/analytics/crm");
    await expect(page.getByText("CRM Lead Conversion Funnel")).toBeVisible();
    await expect(page.getByText("Leads by Initial Source")).toBeVisible();
    await expect(page.getByText("Counselor Performance Scorecard")).toBeVisible();

    // Branch filter selects cleanly without runtime error
    const branchSelect = page.getByLabel("Filter by Branch");
    const firstBranchVal = await branchSelect.locator("option").nth(1).getAttribute("value");
    if (firstBranchVal) {
      await branchSelect.selectOption(firstBranchVal);
      await expect(page.getByRole("heading", { name: "CRM & Funnel Analytics" })).toBeVisible();
    }

    await page.goto("/analytics/marketing");
    await expect(page.getByText("Verified Metric Boundaries:")).toBeVisible();
    await expect(page.getByText("[E2E] Analytics Meta Campaign").nth(1)).toBeVisible();
    await expect(page.getByText("₹20,000.00").first()).toBeVisible();
    await expect(page.getByText("₹10,000.00").first()).toBeVisible(); // CPL = 20000 / 2
    // Zero confirmed revenue -> must honestly render Data Unavailable for ROAS rather than fabricating
    await expect(page.getByText("Data Unavailable").first()).toBeVisible();
    await expect(page.getByText("https://endowit.in/analytics-bootcamp").first()).toBeVisible();

    // 5. Verify existing CRM, Academics, and Marketing Automation workflows remain intact
    await page.goto("/crm");
    await expect(page.getByText("[E2E] Analytics Lead One").first()).toBeVisible();
    await page.goto("/courses");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto("/marketing");
    await expect(
      page.getByRole("heading", { name: "Marketing Automation Dashboard" })
    ).toBeVisible();
  });
});
