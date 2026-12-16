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

test.describe.serial("EndowIT OS Layout, Sidebar, Reports, INR & Customization E2E", () => {
  test("verifies independent sidebar/main scrolling, repeated collapse/expand, Reports 200 + PDF ₹, and Appearance customization", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Verify full-viewport shell without body overflow and independent scroll containers
    await page.setViewportSize({ width: 1280, height: 720 });
    const shellMetrics = await page.evaluate(() => {
      const aside = document.querySelector('aside[aria-label="Primary sidebar"]');
      const nav = document.querySelector('[data-testid="sidebar-scroll-nav"]');
      const main = document.querySelector('[data-testid="main-scroll-content"]');
      return {
        bodyOverflowX: document.documentElement.scrollWidth > window.innerWidth,
        asideHeight: aside ? aside.getBoundingClientRect().height : 0,
        viewportHeight: window.innerHeight,
        navOverflowY: nav ? getComputedStyle(nav).overflowY : "",
        mainOverflowY: main ? getComputedStyle(main).overflowY : "",
      };
    });

    expect(shellMetrics.bodyOverflowX).toBe(false);
    expect(Math.round(shellMetrics.asideHeight)).toBe(shellMetrics.viewportHeight);
    expect(shellMetrics.navOverflowY).toBe("auto");
    expect(shellMetrics.mainOverflowY).toBe("auto");

    // 2. Repeated Sidebar Minimize & Expand cycles without page refresh
    const aside = page.getByLabel("Primary sidebar");
    if ((await aside.getAttribute("data-collapsed")) === "true") {
      await page.getByTestId("sidebar-expand-btn").click();
      await expect(aside).toHaveAttribute("data-collapsed", "false");
    }
    for (let i = 0; i < 3; i++) {
      await expect(aside).toHaveAttribute("data-collapsed", "false");
      await page.getByTestId("sidebar-collapse-btn").click();
      await expect(aside).toHaveAttribute("data-collapsed", "true");
      await expect(page.getByTestId("sidebar-expand-btn")).toBeVisible();
      await page.getByTestId("sidebar-expand-btn").click();
      await expect(aside).toHaveAttribute("data-collapsed", "false");
    }

    // Verify independent scroll: expand several sidebar categories and scroll sidebar without scrolling main
    await aside.getByTestId("sidebar-category-crm").click();
    await aside.getByTestId("sidebar-category-academics").click();
    await aside.getByTestId("sidebar-category-finance").click();
    const scrollIsolation = await page.evaluate(() => {
      const nav = document.querySelector('[data-testid="sidebar-scroll-nav"]')!;
      const main = document.querySelector('[data-testid="main-scroll-content"]')!;
      main.scrollTop = 0;
      nav.scrollTop = 120;
      return {
        navScrollTop: nav.scrollTop,
        mainScrollTop: main.scrollTop,
      };
    });
    expect(scrollIsolation.navScrollTop).toBeGreaterThan(0);
    expect(scrollIsolation.mainScrollTop).toBe(0);

    // 3. Reports Hub (/reports) opens 200 (no 404) & exports PDF/CSV/Excel with Unicode ₹ font
    await page.goto("/reports");
    await expect(page.getByRole("heading", { name: "Academy Reports Hub" })).toBeVisible();
    await expect(page.getByText("Analytics Reports Center").first()).toBeVisible();
    await expect(page.getByText("Financial Statements").first()).toBeVisible();

    const reportPdfRes = await page.request.get(
      "http://127.0.0.1:3005/api/analytics/reports/export?report=revenue&format=pdf&preset=last_30_days"
    );
    expect(reportPdfRes.status()).toBe(200);
    expect(reportPdfRes.headers()["content-type"]).toContain("application/pdf");
    const pdfBuf = await reportPdfRes.body();
    const pdfStr = pdfBuf.toString("latin1");
    expect(pdfStr.startsWith("%PDF-1.")).toBe(true);
    const parsedPdf = await PDFDocument.load(pdfBuf);
    expect(parsedPdf.getPageCount()).toBeGreaterThanOrEqual(1);
    const objDump = parsedPdf.context
      .enumerateIndirectObjects()
      .map(([, v]) => v.toString())
      .join(" ");
    expect(objDump).toContain("NotoSans");

    // Verify no sidebar item links to broken /placement
    await expect(aside.getByRole("link", { name: "Placements" })).toHaveCount(0);

    // 4. Comprehensive Appearance & Customization persistence + Reset
    await page.goto("/settings/appearance");
    await expect(page.getByRole("heading", { name: "Appearance & Customization" })).toBeVisible();
    await expect(page.locator(".inr-currency", { hasText: /₹1,25,000/ }).first()).toBeVisible();

    // Switch to Dark theme & Emerald accent live without reload
    await page.getByTestId("theme-option-dark").click();
    await page.getByTestId("accent-option-emerald").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("button", { name: /Reset to Org Defaults/i })).toBeEnabled();

    // Reload and verify DB persistence
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    // Reset back to org default light theme cleanly
    await page.getByRole("button", { name: /Reset to Org Defaults/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByRole("button", { name: /Reset to Org Defaults/i })).toBeEnabled();
  });
});
