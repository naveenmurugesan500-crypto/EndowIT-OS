import { expect, test, type Page } from "@playwright/test";

const SUPER_ADMIN = {
  email: process.env.E2E_SUPER_ADMIN_EMAIL ?? "naveenmurugesan500@gmail.com",
  password: process.env.E2E_SUPER_ADMIN_PASSWORD ?? "8526411651Nd@",
};

const E2E_MANAGER_B2 = {
  email: "e2e_mgr_b2@endowit.local",
  password: "E2eTestPassword123!",
};

const E2E_UNASSIGNED_COUNSELOR = {
  email: "e2e_unassigned@endowit.local",
  password: "E2eTestPassword123!",
};

const E2E_VIEWER = {
  email: "e2e_viewer_acad@endowit.local",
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

test.describe.serial("EndowIT OS Milestone 3 — Academics E2E, Security, Storage & RBAC", () => {
  let uploadedStudentId = "";
  let uploadedDocId = "";

  test("Full Academics Lifecycle (Courses -> Students -> Storage -> Batches -> Enrollments -> Transfer -> Timetable -> Attendance -> Assessments -> Progress/Certs)", async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Course Management + Syllabus Modules
    await page.goto("/courses");
    await page.getByRole("button", { name: /New Course/i }).click();
    const courseDialog = page.locator("dialog[open]");
    await courseDialog.locator("#course-code").fill("E2E-FSWD");
    await courseDialog.locator("#course-title").fill("[E2E] Full Stack Engineering");
    await courseDialog.locator("#course-duration").fill("16");
    await courseDialog.locator("#course-fee").fill("45000");
    await courseDialog.locator("#course-mode").selectOption("hybrid");
    await courseDialog.locator("#course-syllabus-summary").fill("SQL, React & Deployment");
    await courseDialog.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("[E2E] Full Stack Engineering")).toBeVisible();

    await page.getByRole("button", { name: /Syllabus \(0\)/i }).first().click();
    const modDialog = page.locator("dialog[open]");
    await modDialog.locator("#mod-order").fill("1");
    await modDialog.locator("#mod-title").fill("Database Modeling & RLS");
    await modDialog.locator("#mod-hours").fill("8");
    await modDialog.getByRole("button", { name: "Add Module" }).click();
    await expect(modDialog.getByText("Database Modeling & RLS")).toBeVisible();

    await modDialog.locator("#mod-order").fill("2");
    await modDialog.locator("#mod-title").fill("Next.js Server Actions");
    await modDialog.locator("#mod-hours").fill("12");
    await modDialog.getByRole("button", { name: "Add Module" }).click();
    await expect(modDialog.getByText("Next.js Server Actions")).toBeVisible();
    await modDialog.getByRole("button", { name: "Close modal" }).click();

    // 2. Student Management + Duplicate Phone + CSV Export + Private Storage Upload/Signed Download
    await page.goto("/students");
    await page.getByRole("button", { name: /Register Student/i }).click();
    const stuDialog = page.locator("dialog[open]");
    await stuDialog.locator("#stu-name").fill("[E2E] Aarav Nair");
    await stuDialog.locator("#stu-phone").fill("+91 98111 22334");
    await stuDialog.locator("#stu-email").fill("aarav.e2e@example.com");
    await stuDialog.locator("#stu-city").fill("Bengaluru");
    await stuDialog.locator("#stu-qual").fill("B.Tech");
    await stuDialog.getByRole("button", { name: "Register Student" }).click();
    await expect(page.getByRole("link", { name: "[E2E] Aarav Nair", exact: true })).toBeVisible();

    // Verify duplicate Indian phone detection across variants (without +91)
    await page.getByRole("button", { name: /Register Student/i }).click();
    await stuDialog.locator("#stu-name").fill("[E2E] Aarav Duplicate");
    await stuDialog.locator("#stu-phone").fill("9811122334");
    await stuDialog.getByRole("button", { name: "Register Student" }).click();
    await expect(stuDialog.getByRole("alert")).toContainText("already exists");
    await stuDialog.getByRole("button", { name: "Cancel" }).click();

    // Verify CSV export endpoint works
    const csvRes = await page.request.get("/api/exports/students?format=csv");
    expect(csvRes.status()).toBe(200);
    expect(await csvRes.text()).toContain("[E2E] Aarav Nair");

    // Open Student Detail -> Add Note & Upload Private Document
    await page.getByRole("link", { name: "[E2E] Aarav Nair", exact: true }).click();
    await page.waitForURL("**/students/**");
    uploadedStudentId = page.url().split("/students/")[1]?.split("?")[0] ?? "";
    expect(uploadedStudentId).toMatch(/^[0-9a-f-]{36}$/i);

    await page.getByLabel("Add activity note").fill("[E2E] Verified original ID");
    await page.getByRole("button", { name: "Add Note" }).click();
    await expect(page.getByText("[E2E] Verified original ID")).toBeVisible();

    await page.locator("#doc-title").fill("[E2E] Student ID Proof");
    await page.locator("#doc-file").setInputFiles({
      name: "e2e-id-proof.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n", "utf-8"),
    });
    await page.getByRole("button", { name: "Upload Document" }).click();
    await expect(page.getByText("[E2E] Student ID Proof", { exact: true })).toBeVisible();

    const downloadHref = await page
      .getByRole("link", { name: "Download [E2E] Student ID Proof" })
      .getAttribute("href");
    expect(downloadHref).toContain(`/api/students/${uploadedStudentId}/documents/`);
    uploadedDocId = downloadHref?.split("/documents/")[1]?.split("?")[0] ?? "";

    // Verify Authorized Signed Download returns 60s signed URL & Unauthenticated returns 401
    const signedMetaRes = await page.request.get(
      `/api/students/${uploadedStudentId}/documents/${uploadedDocId}?mode=json`
    );
    expect(signedMetaRes.status()).toBe(200);
    const signedJson = (await signedMetaRes.json()) as { url: string; expiresInSeconds: number };
    expect(signedJson.expiresInSeconds).toBe(60);
    expect(signedJson.url).toContain("token=");

    const anonContext = await browser.newContext();
    const anonRes = await anonContext.request.get(
      `http://127.0.0.1:3005/api/students/${uploadedStudentId}/documents/${uploadedDocId}?mode=json`
    );
    expect(anonRes.status()).toBe(401);
    await anonContext.close();

    // 3. Batch Management (Create Alpha capacity=1 and Beta capacity=2)
    await page.goto("/batches");
    await page.getByRole("button", { name: /New Batch/i }).click();
    const batchDialog = page.locator("dialog[open]");
    await batchDialog.locator("#batch-name").fill("[E2E] Batch Alpha");
    await batchDialog.locator("#batch-capacity").fill("1");
    await batchDialog.locator("#batch-status").selectOption("ongoing");
    await batchDialog.getByRole("button", { name: "Create Batch" }).click();
    await expect(page.getByText("[E2E] Batch Alpha")).toBeVisible();

    await page.getByRole("button", { name: /New Batch/i }).click();
    await batchDialog.locator("#batch-name").fill("[E2E] Batch Beta");
    await batchDialog.locator("#batch-capacity").fill("2");
    await batchDialog.locator("#batch-status").selectOption("ongoing");
    await batchDialog.getByRole("button", { name: "Create Batch" }).click();
    await expect(page.getByText("[E2E] Batch Beta")).toBeVisible();

    // 4. Enrollment Management (Fee snapshot, ₹5,000 discount, Finance invoice hook, duplicate course block)
    await page.goto("/enrollments");
    await page.getByRole("button", { name: /Enroll Student/i }).click();
    const enrDialog = page.locator("dialog[open]");
    await enrDialog
      .locator("#enr-student")
      .selectOption({ label: (await enrDialog.locator("#enr-student option", { hasText: "[E2E] Aarav Nair" }).first().textContent()) ?? "" });
    const alphaOptLabel = await enrDialog
      .locator("#enr-batch option", { hasText: "[E2E] Batch Alpha" })
      .first()
      .textContent();
    await enrDialog.locator("#enr-batch").selectOption({ label: alphaOptLabel ?? "" });
    await enrDialog.locator("#enr-discount").fill("5000");
    await enrDialog.locator("#enr-disc-reason").fill("E2E Scholarship");
    await enrDialog.locator("#enr-invoice-ref").fill("INV-E2E-001");
    await enrDialog.locator("#enr-pay-status").selectOption("invoiced");
    await enrDialog.getByRole("button", { name: "Confirm Enrollment" }).click();
    await expect(page.getByText("INV-E2E-001")).toBeVisible();

    // Verify duplicate active course enrollment is rejected
    await page.getByRole("button", { name: /Enroll Student/i }).click();
    const betaOptLabel = await enrDialog
      .locator("#enr-batch option", { hasText: "[E2E] Batch Beta" })
      .first()
      .textContent();
    await enrDialog.locator("#enr-batch").selectOption({ label: betaOptLabel ?? "" });
    await enrDialog.getByRole("button", { name: "Confirm Enrollment" }).click();
    await expect(enrDialog.getByRole("alert")).toContainText(/active enrollment/i);
    await enrDialog.getByRole("button", { name: "Cancel" }).click();

    // 5. Atomic Batch Transfer (Alpha -> Beta)
    await page.goto("/batches");
    const alphaRow = page.locator("tr", { hasText: "[E2E] Batch Alpha" });
    await alphaRow.getByRole("link", { name: "Roster" }).click();
    await page.waitForURL("**/batches/**");
    await page.getByRole("button", { name: "Transfer" }).first().click();
    const trDialog = page.locator("dialog[open]");
    await trDialog.locator("#transfer-reason").fill("[E2E] Moved to weekend cohort");
    await trDialog.getByRole("button", { name: "Confirm Transfer" }).click();
    await expect(page.getByText("[E2E] Moved to weekend cohort").first()).toBeVisible();

    // 6. Timetable + Conflict Trigger + Reschedule
    await page.goto("/timetable");
    await page.getByRole("button", { name: /Add Weekly Slot/i }).click();
    const ttDialog = page.locator("dialog[open]");
    const ttBetaLabel = await ttDialog
      .locator("#tt-batch option", { hasText: "[E2E] Batch Beta" })
      .first()
      .textContent();
    await ttDialog.locator("#tt-batch").selectOption({ label: ttBetaLabel ?? "" });
    await ttDialog.locator("#tt-day").selectOption("1");
    await ttDialog.locator("#tt-start").fill("10:00");
    await ttDialog.locator("#tt-end").fill("12:00");
    await ttDialog.locator("#tt-location").fill("Lab E2E-1");
    await ttDialog.getByRole("button", { name: "Save Slot" }).click();
    await expect(page.getByText("Lab E2E-1")).toBeVisible();

    // Overlap conflict check
    await page.getByRole("button", { name: /Add Weekly Slot/i }).click();
    await ttDialog.locator("#tt-batch").selectOption({ label: ttBetaLabel ?? "" });
    await ttDialog.locator("#tt-day").selectOption("1");
    await ttDialog.locator("#tt-start").fill("11:00");
    await ttDialog.locator("#tt-end").fill("13:00");
    await ttDialog.locator("#tt-location").fill("Lab Conflict");
    await ttDialog.getByRole("button", { name: "Save Slot" }).click();
    await expect(ttDialog.getByRole("alert")).toContainText(/conflict/i);
    await ttDialog.getByRole("button", { name: "Cancel" }).click();

    // Reschedule
    await page.getByRole("button", { name: /Reschedule/i }).first().click();
    const reschDialog = page.locator("dialog[open]");
    await reschDialog.locator("#resch-reason").fill("[E2E] Holiday shift");
    await reschDialog.getByRole("button", { name: "Confirm Reschedule" }).click();
    await expect(page.getByText("[E2E] Holiday shift").first()).toBeVisible();

    // 7. Attendance Session + Bulk Mark + Immutable Correction
    await page.goto("/attendance");
    await page.getByRole("button", { name: /New Session/i }).click();
    const sessDialog = page.locator("dialog[open]");
    const sessBetaLabel = await sessDialog
      .locator("#sess-batch option", { hasText: "[E2E] Batch Beta" })
      .first()
      .textContent();
    await sessDialog.locator("#sess-batch").selectOption({ label: sessBetaLabel ?? "" });
    await sessDialog.locator("#sess-topic").fill("[E2E] PostgreSQL Locks Session");
    await sessDialog.getByRole("button", { name: "Create Session" }).click();
    await expect(page.getByText("[E2E] PostgreSQL Locks Session")).toBeVisible();

    await page.getByRole("button", { name: "Mark Attendance" }).first().click();
    const markDialog = page.locator("dialog[open]");
    await markDialog.getByLabel("Attendance status for [E2E] Aarav Nair").selectOption("absent");
    await markDialog.getByRole("button", { name: "Save Session Attendance" }).click();
    await expect(page.getByText(/Recorded attendance for 1 student/i)).toBeVisible();

    // Reopen to correct Absent -> Present
    await page.getByRole("button", { name: "View / Mark" }).first().click();
    await markDialog.getByRole("button", { name: "Correct" }).first().click();
    const corrDialog = page.locator("dialog[open]").last();
    await corrDialog.locator("#corr-status").selectOption("present");
    await corrDialog.locator("#corr-reason").fill("[E2E] Joined late online");
    await corrDialog.getByRole("button", { name: "Apply Correction" }).click();
    await expect(page.getByText(/Attendance corrected with immutable audit history/i)).toBeVisible();
    await markDialog.getByRole("button", { name: "Close modal" }).click();

    // 8. Assessment + Marks + Student Progress + Certificate Issuance
    await page.goto("/assessments");
    await page.getByRole("button", { name: /New Assessment/i }).click();
    const assDialog = page.locator("dialog[open]");
    const assBetaLabel = await assDialog
      .locator("#ass-batch option", { hasText: "[E2E] Batch Beta" })
      .first()
      .textContent();
    await assDialog.locator("#ass-batch").selectOption({ label: assBetaLabel ?? "" });
    await assDialog.locator("#ass-title").fill("[E2E] Capstone SQL Test");
    await assDialog.getByRole("button", { name: "Create Assessment" }).click();
    await expect(page.getByText("[E2E] Capstone SQL Test")).toBeVisible();

    await page.getByRole("button", { name: "Gradebook" }).first().click();
    const gradeDialog = page.locator("dialog[open]");
    await gradeDialog.getByLabel("Marks for [E2E] Aarav Nair").fill("88");
    await gradeDialog.getByRole("button", { name: "Save Marks" }).click();
    await expect(page.getByText(/Saved assessment grades/i)).toBeVisible();

    // Student Progress -> check both modules -> Issue Certificate
    await page.goto("/progress");
    await page.getByRole("button", { name: "Modules" }).first().click();
    const progDialog = page.locator("dialog[open]");
    await progDialog.getByRole("button", { name: "Mark Done" }).first().click();
    await expect(progDialog.getByRole("button", { name: "Completed" })).toHaveCount(1);
    await progDialog.getByRole("button", { name: "Mark Done" }).first().click();
    await expect(progDialog.getByRole("button", { name: "Completed" })).toHaveCount(2);
    await progDialog.getByRole("button", { name: "Close modal" }).click();

    await page.getByRole("button", { name: /Issue Cert/i }).first().click();
    await expect(page.getByText(/Certificate CERT-/i)).toBeVisible();

    // Academics Overview Dashboard
    await page.goto("/academics");
    await expect(page.getByRole("heading", { name: "Academics Dashboard" })).toBeVisible();

    await logout(page);
  });

  test("Branch Isolation, Unassigned Staff Lock, Cross-Branch Storage Rejection & Viewer RBAC", async ({
    page,
  }) => {
    // 1. Branch 2 Team Manager MUST NOT see Branch 1 student/batch or download Branch 1 doc
    await loginAs(page, E2E_MANAGER_B2.email, E2E_MANAGER_B2.password);
    await page.goto("/students");
    await expect(page.getByText("[E2E] Aarav Nair")).toHaveCount(0);

    await page.goto("/batches");
    await expect(page.getByText("[E2E] Batch Beta")).toHaveCount(0);

    if (uploadedStudentId && uploadedDocId) {
      const crossBranchRes = await page.request.get(
        `/api/students/${uploadedStudentId}/documents/${uploadedDocId}?mode=json`
      );
      expect([403, 404]).toContain(crossBranchRes.status());
    }
    await logout(page);

    // 2. Unassigned employee (branch_id IS NULL) receives ZERO cross-branch access
    await loginAs(page, E2E_UNASSIGNED_COUNSELOR.email, E2E_UNASSIGNED_COUNSELOR.password);
    await page.goto("/students");
    await expect(page.getByText("[E2E] Aarav Nair")).toHaveCount(0);
    await page.goto("/enrollments");
    await expect(page.getByText("INV-E2E-001")).toHaveCount(0);
    await logout(page);

    // 3. Viewer RBAC restriction check
    await loginAs(page, E2E_VIEWER.email, E2E_VIEWER.password);
    await page.goto("/courses");
    await expect(page.getByRole("button", { name: /New Course/i })).toHaveCount(0);
    await page.goto("/students");
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await page.goto("/assessments");
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await page.goto("/progress");
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await page.goto("/enrollments");
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await logout(page);

    // 4. Super Admin cleanup check: delete uploaded private Storage document via UI button
    if (uploadedStudentId) {
      await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
      await page.goto(`/students/${uploadedStudentId}`);
      await page.getByRole("button", { name: "Delete [E2E] Student ID Proof" }).click();
      await expect(page.getByText("Document deleted.")).toBeVisible();
      await logout(page);
    }
  });
});
