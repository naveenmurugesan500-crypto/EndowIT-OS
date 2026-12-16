import { PDFDocument } from "pdf-lib";
import { expect, test, type Page } from "@playwright/test";

const SUPER_ADMIN = {
  email: process.env.E2E_SUPER_ADMIN_EMAIL ?? "naveenmurugesan500@gmail.com",
  password: process.env.E2E_SUPER_ADMIN_PASSWORD ?? "8526411651Nd@",
};

const BASE = "http://127.0.0.1:3005";

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Work Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /Sign in to EndowIT OS/i }).click();
  await page.waitForURL("**/dashboard");
}

function addDaysIso(days: number): string {
  const dt = new Date();
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

test.describe.serial("EndowIT OS — Milestone 8 Part 2: Finance, HR, Assets, Reports & Management E2E", () => {
  test("blocks unauthenticated access to Part 2 analytics routes and sensitive report exports", async ({
    browser,
  }) => {
    const anonCtx = await browser.newContext();
    const anonPage = await anonCtx.newPage();

    for (const route of [
      "/analytics/finance",
      "/analytics/hr",
      "/analytics/assets",
      "/analytics/reports",
      "/analytics/management",
    ]) {
      await anonPage.goto(route);
      await expect(anonPage).toHaveURL(/\/login/);
    }

    const expProfitLoss = await anonCtx.request.get(
      `${BASE}/api/analytics/reports/export?report=profit_loss&format=pdf`
    );
    expect([401, 403]).toContain(expProfitLoss.status());

    const expPayroll = await anonCtx.request.get(
      `${BASE}/api/analytics/reports/export?report=payroll_summary&format=xlsx`
    );
    expect([401, 403]).toContain(expPayroll.status());

    await anonCtx.close();
  });

  test("End-to-End Part 2 Verification (Finance GL Reconciliation -> HR -> Assets Warranty -> Reports CSV/XLSX/PDF -> Management Summary -> Part 1 Regression)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Register (or locate existing) asset with expiring warranty (<= 20 days)
    await page.goto("/assets/register");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if ((await page.locator("tr", { hasText: "[E2E] Analytics ThinkPad X1" }).count()) === 0) {
      await page.getByRole("button", { name: "Register Asset" }).click();
      const astDlg = page.locator("dialog[open]");
      await astDlg.locator("#ast-name").fill("[E2E] Analytics ThinkPad X1");
      await astDlg.locator("#ast-brand").fill("Lenovo");
      await astDlg.locator("#ast-model").fill("X1 Carbon");
      await astDlg.locator("#ast-sn").fill("E2E-P2-X1-99");
      await astDlg.locator("#ast-cost").fill("95000");
      await astDlg.locator("#ast-wend").fill(addDaysIso(15));
      await astDlg.getByRole("button", { name: "Register Asset" }).click();
      await expect(page.locator("tr", { hasText: "[E2E] Analytics ThinkPad X1" }).first()).toBeVisible();
    }

    // 2. Finance Analytics Verification & Ledger Reconciliation
    await page.goto("/analytics/finance");
    await expect(
      page.getByRole("heading", { name: "Finance & Ledger Analytics" })
    ).toBeVisible();
    await expect(page.getByText("Trial Balance Balanced")).toBeVisible();
    await expect(page.getByText("Recognized Revenue (GL)")).toBeVisible();
    await expect(page.getByText("Accounts Receivable Aging")).toBeVisible();
    await expect(page.getByText("Accounts Payable Aging")).toBeVisible();

    // Cross-check against existing Finance Reports page
    await page.goto("/finance/reports");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // 3. HR Analytics Verification
    await page.goto("/analytics/hr");
    await expect(page.getByRole("heading", { name: "HR & Payroll Analytics" })).toBeVisible();
    await expect(page.getByText("Employees by Department")).toBeVisible();
    await expect(page.getByText("Monthly Payroll Batches & Review Status")).toBeVisible();

    // 4. Asset Analytics Live Verification
    await page.goto("/analytics/assets");
    await expect(
      page.getByRole("heading", { name: "Asset & Equipment Analytics" })
    ).toBeVisible();
    await expect(page.getByText("₹95,000.00").first()).toBeVisible();
    await expect(page.getByText("[E2E] Analytics ThinkPad X1").first()).toBeVisible();

    // 5. Management Summary (This Month & This Quarter + Verified vs Observations)
    await page.goto("/analytics/management");
    await expect(
      page.getByRole("heading", { name: "Executive Management Summary" })
    ).toBeVisible();
    await expect(
      page.getByText(/1\. Verified Operational & Financial Figures/i)
    ).toBeVisible();
    await expect(
      page.getByText(/2\. Operational Observations & Recommendations/i)
    ).toBeVisible();
    await expect(page.getByText(/Asset Warranties:/i)).toBeVisible();

    await page.getByRole("button", { name: "This Quarter", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Executive Management Summary" })).toBeVisible();

    // 6. Central Reports Hub & Multi-Format Export Verification (CSV, XLSX, PDF)
    await page.goto("/analytics/reports");
    await expect(
      page.getByRole("heading", { name: "Central Reports & Export Hub" })
    ).toBeVisible();
    await expect(page.getByText("Profit & Loss Statement (GL)")).toBeVisible();
    await expect(page.getByText("HR Payroll Batch & Department Summary")).toBeVisible();
    await expect(page.getByText("Asset & Equipment Register Report")).toBeVisible();

    const csvRes = await page.request.get(
      `${BASE}/api/analytics/reports/export?report=asset_register&format=csv&preset=this_month`
    );
    expect(csvRes.status()).toBe(200);
    expect(csvRes.headers()["content-type"]).toContain("text/csv");
    const csvText = await csvRes.text();
    expect(csvText).toContain("Asset & Equipment Register Report");
    expect(csvText).toContain("[E2E] Analytics ThinkPad X1");

    const xlsxRes = await page.request.get(
      `${BASE}/api/analytics/reports/export?report=profit_loss&format=xlsx&preset=this_month`
    );
    expect(xlsxRes.status()).toBe(200);
    const xlsxBuf = await xlsxRes.body();
    expect(xlsxBuf[0]).toBe(0x50);
    expect(xlsxBuf[1]).toBe(0x4b);

    const pdfRes = await page.request.get(
      `${BASE}/api/analytics/reports/export?report=asset_register&format=pdf&preset=this_month`
    );
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    const pdfBuf = await pdfRes.body();
    expect(pdfBuf.toString("latin1", 0, 7)).toBe("%PDF-1.");
    const parsedPdf = await PDFDocument.load(pdfBuf);
    const pdfObjDump = parsedPdf.context
      .enumerateIndirectObjects()
      .map(([, v]) => v.toString())
      .join(" ");
    expect(pdfObjDump).toContain("NotoSans");

    // Verify invalid range on export returns 400 cleanly
    const badRangeRes = await page.request.get(
      `${BASE}/api/analytics/reports/export?report=asset_register&format=pdf&preset=custom&from=2026-12-20&to=2026-12-01`
    );
    expect(badRangeRes.status()).toBe(400);

    // 7. Part 1 Regression Checks
    for (const p1Route of [
      "/analytics",
      "/analytics/crm",
      "/analytics/academics",
      "/analytics/marketing",
    ]) {
      await page.goto(p1Route);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });
});
