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

test.describe.serial("EndowIT OS Milestone 4 — Complete Finance & Accounting ERP E2E", () => {
  test("End-to-End Double-Entry Finance Lifecycle (COA -> Journals & Reversal -> Enrollment Invoice -> Multi/Partial Payments -> Credit Note -> AP & Expenses -> Banking Reconciliation -> GST & Financial Statements)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Chart of Accounts & Financial Periods
    await page.goto("/finance/accounts");
    await expect(page.getByRole("heading", { name: /Chart of Accounts/i })).toBeVisible();
    await expect(page.getByText("1200")).toBeVisible();
    await expect(page.getByText("4100")).toBeVisible();

    await page.getByRole("button", { name: /New GL Account/i }).click();
    const coaDialog = page.locator("dialog[open]");
    await coaDialog.locator("#coa-code").fill("5890");
    await coaDialog.locator("#coa-type").selectOption("expense");
    await coaDialog.locator("#coa-name").fill("[E2E] Visiting Speaker Honorarium");
    await coaDialog.getByRole("button", { name: "Create Account" }).click();
    await expect(page.getByText("[E2E] Visiting Speaker Honorarium")).toBeVisible();

    await page.goto("/finance/periods");
    await expect(page.getByText("FY2026-27")).toBeVisible();

    // 2. Post Balanced Manual Journal & Reverse It
    await page.goto("/finance/journals");
    await page.getByRole("button", { name: /Post Journal Voucher/i }).click();
    const jvDialog = page.locator("dialog[open]");
    await jvDialog.locator("#jv-desc").fill("[E2E] Prepayment Adjustment Entry");
    const acctSelects = jvDialog.locator("select[id^='jv-acct-']");
    const drInputs = jvDialog.locator("input[id^='jv-dr-']");
    const crInputs = jvDialog.locator("input[id^='jv-cr-']");

    await acctSelects.nth(0).selectOption({ index: 1 });
    await drInputs.nth(0).fill("2500");
    await acctSelects.nth(1).selectOption({ index: 2 });
    await crInputs.nth(1).fill("2500");
    await expect(jvDialog.getByText("Balanced (Ready to Post)")).toBeVisible();
    await jvDialog.getByRole("button", { name: "Post Immutable Voucher" }).click();
    await expect(page.getByText("[E2E] Prepayment Adjustment Entry")).toBeVisible();

    // Reverse that manual voucher
    await page
      .locator("tr", { hasText: "[E2E] Prepayment Adjustment Entry" })
      .getByRole("button", { name: "Reverse" })
      .click();
    const revDialog = page.locator("dialog[open]");
    await revDialog.locator("#rev-reason").fill("[E2E] Reversal verification check");
    await revDialog.getByRole("button", { name: "Post Mirror Reversal" }).click();
    await expect(page.getByText(/Original entry is sealed as reversed/i)).toBeVisible();

    // Check General Ledger
    await page.goto("/finance/ledger");
    await expect(page.getByText("[E2E] Prepayment Adjustment Entry").first()).toBeVisible();

    // 3. Create Academic Course -> Student -> Batch -> Enrollment to test Revenue Integration
    await page.goto("/courses");
    await page.getByRole("button", { name: /New Course/i }).click();
    const courseDialog = page.locator("dialog[open]");
    await courseDialog.locator("#course-code").fill("E2E-FIN");
    await courseDialog.locator("#course-title").fill("[E2E] Finance ERP Bootcamp");
    await courseDialog.locator("#course-duration").fill("12");
    await courseDialog.locator("#course-fee").fill("59000");
    await courseDialog.locator("#course-mode").selectOption("hybrid");
    await courseDialog.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("[E2E] Finance ERP Bootcamp")).toBeVisible();

    await page.goto("/batches");
    await page.getByRole("button", { name: /New Batch/i }).click();
    const batchDialog = page.locator("dialog[open]");
    await batchDialog.locator("#batch-name").fill("[E2E] Finance Morning Batch");
    await batchDialog.locator("#batch-capacity").fill("25");
    await batchDialog.locator("#batch-status").selectOption("ongoing");
    await batchDialog.getByRole("button", { name: "Create Batch" }).click();
    await expect(page.getByText("[E2E] Finance Morning Batch")).toBeVisible();

    await page.goto("/students");
    await page.getByRole("button", { name: /Register Student/i }).click();
    const stuDialog = page.locator("dialog[open]");
    await stuDialog.locator("#stu-name").fill("[E2E] Priya Finance");
    await stuDialog.locator("#stu-phone").fill("9876501234");
    await stuDialog.getByRole("button", { name: "Register Student" }).click();
    await expect(page.getByRole("link", { name: "[E2E] Priya Finance", exact: true })).toBeVisible();

    await page.goto("/enrollments");
    await page.getByRole("button", { name: /Enroll Student/i }).click();
    const enrDialog = page.locator("dialog[open]");
    const stuLabel = await enrDialog
      .locator("#enr-student option", { hasText: "[E2E] Priya Finance" })
      .first()
      .textContent();
    await enrDialog.locator("#enr-student").selectOption({ label: stuLabel ?? "" });
    const batchLabel = await enrDialog
      .locator("#enr-batch option", { hasText: "[E2E] Finance Morning Batch" })
      .first()
      .textContent();
    await enrDialog.locator("#enr-batch").selectOption({ label: batchLabel ?? "" });
    await enrDialog.getByRole("button", { name: "Confirm Enrollment" }).click();
    await expect(page.locator("table").getByText("[E2E] Priya Finance", { exact: true })).toBeVisible();

    // 4. Generate Tuition Invoice from Enrollment Link (59,000 inclusive -> 50,000 + 4,500 CGST + 4,500 SGST)
    await page
      .locator("tr", { hasText: "[E2E] Priya Finance" })
      .getByRole("link", { name: "Generate Invoice" })
      .click();
    await page.waitForURL("**/finance/invoices?enrollmentId=*");
    const enrInvDialog = page.locator("dialog[open]");
    await expect(enrInvDialog).toBeVisible();
    await enrInvDialog.getByRole("button", { name: "Generate & Post Invoice" }).click();
    await expect(page.getByText(/Generated tuition invoice INV-/i)).toBeVisible();

    // Issue partial Credit Note (₹9,000) -> Remaining balance becomes ₹50,000
    await page
      .locator("tr", { hasText: "[E2E] Priya Finance" })
      .getByRole("button", { name: "Credit Note" })
      .click();
    const cnDialog = page.locator("dialog[open]");
    await cnDialog.locator("#cn-amount").fill("9000");
    await cnDialog.locator("#cn-reason").fill("[E2E] Scholarship merit concession");
    await cnDialog.getByRole("button", { name: "Issue Credit Note" }).click();
    await expect(page.getByText(/Issued credit note CN-/i)).toBeVisible();

    // 5. Partial Payment Collection (₹30,000) -> AR Aging Check -> Final Payment (₹20,000) -> Settled
    await page
      .locator("tr", { hasText: "[E2E] Priya Finance" })
      .getByRole("link", { name: "Collect" })
      .click();
    await page.waitForURL("**/finance/payments*");
    const payDialog = page.locator("dialog[open]");
    await expect(payDialog).toBeVisible();
    await payDialog.locator("#pay-amt").fill("30000");
    await payDialog.getByRole("button", { name: "Auto-Fill Oldest First" }).click();
    await payDialog.locator("#pay-ref").fill("UTR-E2E-PART1");
    await payDialog.getByRole("button", { name: "Record Fee Receipt" }).click();
    await expect(page.getByText(/Recorded receipt RCPT-/i)).toBeVisible();

    // Verify AR Aging shows ₹20,000 remaining
    await page.goto("/finance/receivables");
    await expect(page.locator("table").getByText("[E2E] Priya Finance", { exact: true })).toBeVisible();
    await expect(page.locator("table").getByText(/20,000/).first()).toBeVisible();

    // Collect remaining ₹20,000
    await page
      .locator("tr", { hasText: "[E2E] Priya Finance" })
      .getByRole("link", { name: "Collect" })
      .click();
    const payDialog2 = page.locator("dialog[open]");
    await payDialog2.locator("#pay-ref").fill("UTR-E2E-FINAL");
    await payDialog2.getByRole("button", { name: "Record Fee Receipt" }).click();
    await expect(page.getByText(/Recorded receipt RCPT-/i)).toBeVisible();

    // Verify AR Aging is cleared for Priya Finance
    await page.goto("/finance/receivables");
    await expect(page.locator("table").getByText("[E2E] Priya Finance", { exact: true })).toHaveCount(0);

    // 6. Vendors, Accounts Payable Bill & Payout
    await page.goto("/finance/payables");
    await page.getByRole("button", { name: /Add Vendor/i }).click();
    const vndDialog = page.locator("dialog[open]");
    await vndDialog.locator("#vnd-name").fill("[E2E] Cloud Hosting India");
    await vndDialog.locator("#vnd-gstin").fill("29ABCDE1234F1Z5");
    await vndDialog.getByRole("button", { name: "Save Vendor" }).click();
    await expect(page.getByText(/Vendor VND-.* registered/i)).toBeVisible();

    await page.getByRole("button", { name: /Record Vendor Bill/i }).click();
    const billDialog = page.locator("dialog[open]");
    await billDialog
      .locator("#bill-vendor option", { hasText: "[E2E] Cloud Hosting India" })
      .waitFor({ state: "attached" });
    await billDialog.locator("#bill-sub").fill("10000");
    await billDialog.locator("#bill-ref").fill("SUP-E2E-101");
    await billDialog.getByRole("button", { name: "Post Vendor Bill" }).click();
    await expect(page.getByText(/Recorded vendor bill BILL-/i)).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Cloud Hosting India" })
      .getByRole("button", { name: "Pay Bill" })
      .click();
    const payBillDialog = page.locator("dialog[open]");
    await payBillDialog.locator("#vp-ref").fill("NEFT-E2E-BILL");
    await payBillDialog.getByRole("button", { name: "Record Vendor Payout" }).click();
    await expect(page.getByText(/Paid vendor bill via VPAY-/i)).toBeVisible();

    // 7. Operating Expense Submit + Approve & Post
    await page.goto("/finance/expenses");
    await page.getByRole("button", { name: /Submit Expense/i }).click();
    const expDialog = page.locator("dialog[open]");
    await expDialog.locator("#exp-payee").fill("[E2E] Meta Ads India");
    await expDialog.locator("#exp-desc").fill("[E2E] Lead Gen December Campaign");
    await expDialog.locator("#exp-sub").fill("5000");
    await expDialog.getByRole("button", { name: "Submit Expense" }).click();
    await expect(page.getByText(/Submitted expense EXP-/i)).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Meta Ads India" })
      .getByRole("button", { name: /Approve & Post/i })
      .click();
    const appDialog = page.locator("dialog[open]");
    await appDialog.getByRole("button", { name: /Approve & Post GL/i }).click();
    await expect(page.getByText(/Approved & posted EXP-/i)).toBeVisible();

    // 8. Banking Contra Transfer & Statement Reconciliation
    await page.goto("/finance/banking");
    await page.getByRole("button", { name: /Contra Transfer/i }).click();
    const trDialog = page.locator("dialog[open]");
    await trDialog.locator("#tr-amt").fill("1000");
    await trDialog.locator("#tr-ref").fill("CONTRA-E2E-01");
    await trDialog.locator("#tr-notes").fill("[E2E] Deposit drawer to bank");
    await trDialog.getByRole("button", { name: "Post Contra Transfer" }).click();
    await expect(page.getByText(/Posted contra transfer voucher/i)).toBeVisible();

    await page
      .locator("tr", { hasText: "UTR-E2E-PART1" })
      .getByRole("button", { name: "Match Statement" })
      .click();
    await expect(
      page.locator("tr", { hasText: "UTR-E2E-PART1" }).getByRole("button", { name: "Unmatch" })
    ).toBeVisible();

    // 9. GST Return Summary, Financial Reports (TB = Balanced, BS = Reconciled), Export & Dashboard
    await page.goto("/finance/gst");
    await expect(page.getByRole("heading", { name: /GST Return Summary/i })).toBeVisible();

    await page.goto("/finance/reports");
    await expect(page.getByText("Balanced", { exact: true })).toBeVisible();
    await expect(page.getByText("₹0.00 Diff")).toBeVisible();

    await page.getByRole("button", { name: "Balance Sheet" }).click();
    await expect(page.getByText("Reconciled (₹0.00 Variance)")).toBeVisible();

    // Test authenticated XLSX export endpoint
    const exportRes = await page.request.get("/api/exports/trial_balance?format=xlsx");
    expect(exportRes.status()).toBe(200);
    expect(exportRes.headers()["content-type"]).toContain("spreadsheetml");

    // Verify Finance Dashboard loads all KPIs cleanly
    await page.goto("/finance");
    await expect(page.getByText(/Trial Balance: Balanced/i)).toBeVisible();
  });
});
