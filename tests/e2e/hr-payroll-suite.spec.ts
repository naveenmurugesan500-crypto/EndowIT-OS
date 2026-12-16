import { expect, test, type Page } from "@playwright/test";

const SUPER_ADMIN = {
  email: process.env.E2E_SUPER_ADMIN_EMAIL ?? "naveenmurugesan500@gmail.com",
  password: process.env.E2E_SUPER_ADMIN_PASSWORD ?? "8526411651Nd@",
};

// Minimal valid 1x1 PNG bytes for private document storage upload testing
const SAMPLE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";

async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Work Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /Sign in to EndowIT OS/i }).click();
  await page.waitForURL("**/dashboard");
}

test.describe.serial("EndowIT OS Milestone 5 — Complete HR & Payroll ERP E2E", () => {
  test("blocks unauthenticated access to HR exports and private employee documents", async ({
    browser,
  }) => {
    const anonCtx = await browser.newContext();
    const expRes = await anonCtx.request.get("http://127.0.0.1:3005/api/exports/employees?format=xlsx");
    expect([401, 403]).toContain(expRes.status());

    const docRes = await anonCtx.request.get(
      "http://127.0.0.1:3005/api/employees/00000000-0000-4000-8000-000000000001/documents/00000000-0000-4000-8000-000000000002?mode=json"
    );
    expect([401, 403]).toContain(docRes.status());
    await anonCtx.close();
  });

  test("End-to-End HR, Attendance, Leave, Salary, Reimbursements, Reversal, Payroll-GL & Appraisals", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Organization: Department & Designation
    await page.goto("/hr/organization");
    await expect(page.getByRole("heading", { name: /Organization & Job Roles/i })).toBeVisible();

    await page.getByRole("button", { name: "Add Department" }).click();
    const deptDlg = page.locator("dialog[open]");
    await deptDlg.locator("#dept-code").fill("e2e_cloud");
    await deptDlg.locator("#dept-name").fill("[E2E] Cloud Delivery");
    await deptDlg.locator("#dept-desc").fill("E2E verification department");
    await deptDlg.getByRole("button", { name: "Save Department" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Cloud Delivery" })).toBeVisible();

    await page.getByRole("button", { name: "Add Designation" }).click();
    const desigDlg = page.locator("dialog[open]");
    await desigDlg.locator("#desig-code").fill("CLDAR");
    await desigDlg.locator("#desig-title").fill("[E2E] Cloud Architect");
    await desigDlg.getByRole("button", { name: "Save Designation" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Cloud Architect" })).toBeVisible();

    // 2. Shifts & Holiday Calendar
    await page.goto("/hr/shifts");
    await page.getByRole("button", { name: "New Shift" }).click();
    const shiftDlg = page.locator("dialog[open]");
    await shiftDlg.locator("#shift-code").fill("E2EMID");
    await shiftDlg.locator("#shift-name").fill("[E2E] Midday Shift");
    await shiftDlg.getByRole("button", { name: "Save Shift" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Midday Shift" })).toBeVisible();

    await page.getByRole("button", { name: "Add Holiday" }).click();
    const holDlg = page.locator("dialog[open]");
    await holDlg.locator("#hol-date").fill("2026-12-25");
    await holDlg.locator("#hol-name").fill("[E2E] Founders Day");
    await holDlg.getByRole("button", { name: "Add Holiday" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Founders Day" })).toBeVisible();

    // 3. Employee Registration + Masked Metadata + Private Document Upload / 60s Signed URL
    await page.goto("/hr/employees");
    await page.getByRole("button", { name: "Register Employee" }).click();
    const empDlg = page.locator("dialog[open]");
    await empDlg.locator("#emp-name").fill("[E2E] Vikram HR");
    await empDlg.locator("#emp-phone").fill("9876543299");
    await empDlg.locator("#emp-email").fill("vikram.e2e@endowit.in");
    await empDlg.locator("#emp-join").fill("2026-11-01");
    await empDlg.locator("#emp-salary").fill("50000");
    await empDlg.locator("#emp-pan").fill("ABCDE1234F");
    await empDlg.locator("#emp-bank").fill("HDFC Bank");
    await empDlg.locator("#emp-acct").fill("9988776655");
    await empDlg.locator("#emp-emerg-name").fill("Sita HR");
    await empDlg.locator("#emp-emerg-phone").fill("9876500002");
    await empDlg.getByRole("button", { name: "Register Employee" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Vikram HR" })).toBeVisible();

    await page.locator("tr", { hasText: "[E2E] Vikram HR" }).getByRole("link", { name: "View" }).click();
    await page.waitForURL("**/hr/employees/*");
    await expect(page.getByText("XXXXXX234F")).toBeVisible();
    await expect(page.getByText(/••••6655/)).toBeVisible();

    await page.locator("#doc-title").fill("[E2E] Signed Offer Letter");
    await page.locator("#doc-file").setInputFiles({
      name: "offer-letter-e2e.png",
      mimeType: "image/png",
      buffer: Buffer.from(SAMPLE_PNG_BASE64, "base64"),
    });
    await page.getByRole("button", { name: "Upload Document" }).click();
    await expect(page.getByText("[E2E] Signed Offer Letter")).toBeVisible();

    const downloadHref = await page
      .locator("a", { hasText: "Download (60s Signed URL)" })
      .first()
      .getAttribute("href");
    expect(downloadHref).toBeTruthy();
    const signedJsonRes = await page.request.get(
      (downloadHref ?? "").replace("?download=1", "?mode=json")
    );
    expect(signedJsonRes.status()).toBe(200);
    const signedPayload = await signedJsonRes.json();
    expect(signedPayload.expiresInSeconds).toBe(60);
    expect(signedPayload.url).toContain("token=");

    // 4. Attendance Marking (Half Day + Overtime in Nov 2026)
    await page.goto("/hr/attendance?date=2026-11-10&month=2026-11");
    await page.getByRole("button", { name: /Mark \/ Adjust Attendance/i }).click();
    const attDlg = page.locator("dialog[open]");
    await attDlg.locator("#mark-date").fill("2026-11-10");
    await attDlg.locator("#mark-status").selectOption("half_day");
    await attDlg.locator("#mark-ot").fill("120");
    await attDlg.locator("#mark-notes").fill("[E2E] Half day + 2h OT");
    await attDlg.getByRole("button", { name: "Save Attendance" }).click();
    await expect(page.getByText("Half Day").first()).toBeVisible();

    // 5. Leave Application, Overlap Guard, and Approval
    await page.goto("/hr/leave");
    await page.getByRole("button", { name: "Apply Leave" }).click();
    const lvDlg1 = page.locator("dialog[open]");
    await lvDlg1.locator("#leave-start").fill("2026-12-15");
    await lvDlg1.locator("#leave-end").fill("2026-12-16");
    await lvDlg1.locator("#leave-reason").fill("[E2E] Family Function");
    await lvDlg1.getByRole("button", { name: "Submit Leave" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Family Function" })).toBeVisible();

    // Overlap check should block overlapping request
    await page.getByRole("button", { name: "Apply Leave" }).click();
    const lvDlg2 = page.locator("dialog[open]");
    await lvDlg2.locator("#leave-start").fill("2026-12-16");
    await lvDlg2.locator("#leave-end").fill("2026-12-17");
    await lvDlg2.locator("#leave-reason").fill("[E2E] Overlap Attempt");
    await lvDlg2.getByRole("button", { name: "Submit Leave" }).click();
    await expect(page.getByText(/Leave dates overlap/i)).toBeAttached();
    await lvDlg2.getByRole("button", { name: "Cancel" }).click();

    // Approve initial leave request
    await page
      .locator("tr", { hasText: "[E2E] Family Function" })
      .getByRole("button", { name: "Approve" })
      .click();
    await expect(
      page.locator("tr", { hasText: "[E2E] Family Function" }).getByText("Approved")
    ).toBeVisible();

    // 6. Salary Structure & Salary Advance Disbursement (DR 1410 / CR Bank)
    await page.goto("/hr/salary");
    await page.getByRole("button", { name: "Configure Structure" }).click();
    const ssDlg = page.locator("dialog[open]");
    await ssDlg.locator("#ss-basic").fill("30000");
    await ssDlg.locator("#ss-hra").fill("12000");
    await ssDlg.locator("#ss-conv").fill("3000");
    await ssDlg.locator("#ss-spec").fill("5000");
    await ssDlg.locator("#ss-pf").fill("1800");
    await ssDlg.locator("#ss-pt").fill("200");
    await ssDlg.locator("#ss-tds").fill("1000");
    await ssDlg.getByRole("button", { name: "Save Structure" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Vikram HR" }).getByText("₹47,000.00")).toBeVisible();

    await page.getByRole("button", { name: "Issue Advance" }).click();
    const advDlg = page.locator("dialog[open]");
    await advDlg.locator("#adv-amt").fill("10000");
    await advDlg.locator("#adv-emi").fill("5000");
    await advDlg.locator("#adv-reason").fill("[E2E] Relocation Advance");
    await advDlg.getByRole("button", { name: "Submit Advance" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Relocation Advance" })).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Relocation Advance" })
      .getByRole("button", { name: "Disburse" })
      .click();
    await page.locator("dialog[open]").getByRole("button", { name: "Disburse & Post GL" }).click();
    await expect(page.getByText(/posted to Finance GL \(DR 1410\)/i)).toBeVisible();

    // 7. Expense Reimbursement Claim & Approval
    await page.goto("/hr/reimbursements");
    await page.getByRole("button", { name: "Submit Claim" }).click();
    const rmbDlg = page.locator("dialog[open]");
    await rmbDlg.locator("#rmb-cat").selectOption("internet");
    await rmbDlg.locator("#rmb-amt").fill("1200");
    await rmbDlg.locator("#rmb-title").fill("[E2E] Broadband Fiber Expense");
    await rmbDlg.getByRole("button", { name: "Submit Claim" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Broadband Fiber Expense" })).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Broadband Fiber Expense" })
      .getByRole("button", { name: "Approve" })
      .click();
    await expect(
      page.locator("tr", { hasText: "[E2E] Broadband Fiber Expense" }).getByText("Approved")
    ).toBeVisible();

    // 8. Monthly Payroll: 2026-11 Accrual & Reversal + 2026-12 Adjust, Accrue & Pay via Bank
    await page.goto("/hr/payroll");
    await page.getByRole("button", { name: "Generate Monthly Payroll" }).click();
    let genDlg = page.locator("dialog[open]");
    await genDlg.locator("#gen-month").fill("2026-11");
    await genDlg.locator("#gen-notes").fill("[E2E] Reversal check batch");
    await genDlg.getByRole("button", { name: "Generate Draft Batch" }).click();
    await expect(page.getByText("2026-11").first()).toBeVisible();

    await page
      .locator("tr", { hasText: "2026-11" })
      .first()
      .getByRole("button", { name: /Approve & Post GL/i })
      .click();
    await page.locator("dialog[open]").getByRole("button", { name: /Confirm Approval & Post/i }).click();
    await expect(page.getByText(/Payroll batch approved & posted/i)).toBeVisible();

    await page
      .locator("tr", { hasText: "2026-11" })
      .first()
      .getByRole("button", { name: "Reverse" })
      .click();
    const revDlg = page.locator("dialog[open]");
    await revDlg.locator("#rev-reason").fill("[E2E] Mirror payroll reversal check");
    await revDlg.getByRole("button", { name: "Confirm GL Reversal" }).click();
    await expect(page.getByText(/mirror Finance GL reversal entry/i)).toBeVisible();

    // Now generate 2026-12 payroll batch, adjust draft incentive, approve & pay via bank
    await page.getByRole("button", { name: "Generate Monthly Payroll" }).click();
    genDlg = page.locator("dialog[open]");
    await genDlg.locator("#gen-month").fill("2026-12");
    await genDlg.locator("#gen-notes").fill("[E2E] December Payout Batch");
    await genDlg.getByRole("button", { name: "Generate Draft Batch" }).click();
    await expect(page.getByText("2026-12").first()).toBeVisible();

    await page
      .locator("tr", { hasText: "2026-12" })
      .filter({ has: page.getByRole("button", { name: "Adjust" }) })
      .first()
      .getByRole("button", { name: "Adjust" })
      .click();
    const adjDlg = page.locator("dialog[open]");
    await adjDlg.locator("#adj-inc").fill("2000");
    await adjDlg.getByRole("button", { name: "Update Draft Payslip" }).click();
    await expect(page.getByText("Draft payslip adjustments saved.")).toBeVisible();

    await page
      .locator("tr", { hasText: "2026-12" })
      .filter({ has: page.getByRole("button", { name: /Approve & Post GL/i }) })
      .first()
      .getByRole("button", { name: /Approve & Post GL/i })
      .click();
    await page.locator("dialog[open]").getByRole("button", { name: /Confirm Approval & Post/i }).click();
    await expect(page.getByText(/Payroll batch approved & posted/i)).toBeVisible();

    await page
      .locator("tr", { hasText: "2026-12" })
      .filter({ has: page.getByRole("button", { name: "Pay via Bank" }) })
      .first()
      .getByRole("button", { name: "Pay via Bank" })
      .click();
    const payDlg = page.locator("dialog[open]");
    await payDlg.locator("#pay-ref").fill("UTR-E2E-HR-12");
    await payDlg.getByRole("button", { name: "Disburse Salaries" }).click();
    await expect(page.getByText(/Payroll disbursed from bank account/i)).toBeVisible();

    // 9. Payslip View Modal
    await page.goto("/hr/payslips");
    await page
      .locator("tr", { hasText: "2026-12" })
      .first()
      .getByRole("button", { name: /View \/ Print/i })
      .click();
    await expect(page.getByText("Net Take-Home Pay (INR)")).toBeVisible();
    await page
      .locator("dialog[open]")
      .getByRole("button", { name: "Close", exact: true })
      .click();

    // 10. Performance Review & Acknowledgement
    await page.goto("/hr/performance");
    await page.getByRole("button", { name: "Submit Review" }).click();
    const revPerfDlg = page.locator("dialog[open]");
    await revPerfDlg.locator("#rev-goals").fill("[E2E] Cloud Curriculum Delivery");
    await revPerfDlg.locator("#rev-score").fill("4.6");
    await revPerfDlg.locator("#rev-inc").fill("12");
    await revPerfDlg.getByRole("button", { name: "Submit Review" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Cloud Curriculum Delivery" })).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Cloud Curriculum Delivery" })
      .getByRole("button", { name: "Acknowledge" })
      .click();
    await expect(
      page.locator("tr", { hasText: "[E2E] Cloud Curriculum Delivery" }).getByText("Acknowledged")
    ).toBeVisible();

    // 11. HR Dashboard, Analytics & Exports Verification
    await page.goto("/hr");
    await expect(page.getByRole("heading", { name: /HR & Payroll Workspace/i })).toBeVisible();
    await page.goto("/hr/analytics");
    await expect(page.getByText("Department-Wise Workforce Distribution")).toBeVisible();

    for (const entity of ["employees", "staff_attendance", "payroll"]) {
      const res = await page.request.get(`/api/exports/${entity}?format=xlsx`);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain("spreadsheetml");
    }

    // 12. Verify Double-Entry Finance Reconciliation after Payroll Accrual, Reversal, Advance & Payout
    await page.goto("/finance/reports");
    await expect(page.getByText("Balanced", { exact: true })).toBeVisible();
    await expect(page.getByText("₹0.00 Diff")).toBeVisible();
    await page.getByRole("button", { name: "Balance Sheet" }).click();
    await expect(page.getByText("Reconciled (₹0.00 Variance)")).toBeVisible();
  });
});
