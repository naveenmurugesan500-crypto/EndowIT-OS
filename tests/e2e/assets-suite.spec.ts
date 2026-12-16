import { expect, test, type Page } from "@playwright/test";

const SUPER_ADMIN = {
  email: process.env.E2E_SUPER_ADMIN_EMAIL ?? "naveenmurugesan500@gmail.com",
  password: process.env.E2E_SUPER_ADMIN_PASSWORD ?? "8526411651Nd@",
};

const SAMPLE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=";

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

test.describe.serial("EndowIT OS — Lightweight Asset & Equipment Management E2E", () => {
  test("blocks unauthenticated access to asset exports and private asset documents", async ({
    browser,
  }) => {
    const anonCtx = await browser.newContext();
    const expRes = await anonCtx.request.get(
      "http://127.0.0.1:3005/api/exports/assets_register?format=xlsx"
    );
    expect([401, 403]).toContain(expRes.status());

    const docRes = await anonCtx.request.get(
      "http://127.0.0.1:3005/api/assets/00000000-0000-4000-8000-000000000001/documents/00000000-0000-4000-8000-000000000002?mode=json"
    );
    expect([401, 403]).toContain(docRes.status());
    await anonCtx.close();
  });

  test("End-to-End Asset Lifecycle (Categories -> Register -> Private Docs -> GL Capitalization -> Assign/Return -> Transfers -> Maintenance & Repair GL -> Warranty Alerts -> Reports & Reconciliation)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 0. Register 2 active employees for assignment & employee-to-employee transfer testing
    await page.goto("/hr/employees");
    for (const [name, phone] of [
      ["[E2E] Asset Holder One", "9876501111"],
      ["[E2E] Asset Holder Two", "9876502222"],
    ]) {
      await page.getByRole("button", { name: "Register Employee" }).click();
      const empDlg = page.locator("dialog[open]");
      await empDlg.locator("#emp-name").fill(name);
      await empDlg.locator("#emp-phone").fill(phone);
      await empDlg.getByRole("button", { name: "Register Employee" }).click();
      await expect(page.locator("tr", { hasText: name })).toBeVisible();
    }

    // 1. Asset Settings: Add custom category
    await page.goto("/assets/settings");
    await page.getByRole("button", { name: "Add Category" }).click();
    const catDlg = page.locator("dialog[open]");
    await catDlg.locator("#acat-code").fill("e2e_board");
    await catDlg.locator("#acat-name").fill("[E2E] Smartboards");
    await catDlg.getByRole("button", { name: "Save Category" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Smartboards" })).toBeVisible();

    // 2. Register 2 Assets (one eligible for GL capitalization, one flagged as already booked in Finance)
    await page.goto("/assets/register");
    await page.getByRole("button", { name: "Register Asset" }).click();
    let astDlg = page.locator("dialog[open]");
    await astDlg.locator("#ast-name").fill("[E2E] Dell Latitude 5440");
    await astDlg.locator("#ast-brand").fill("Dell");
    await astDlg.locator("#ast-model").fill("Latitude 5440");
    await astDlg.locator("#ast-sn").fill("E2E-SN-5440");
    await astDlg.locator("#ast-cost").fill("55000");
    await astDlg.locator("#ast-loc").fill("Faculty Bay 1");
    await astDlg.locator("#ast-wend").fill(addDaysIso(20)); // Triggers Expiring <= 30d alert
    await astDlg.locator("#ast-wprov").fill("Dell ProSupport");
    await astDlg.locator("#ast-wref").fill("WR-E2E-5440");
    await astDlg.getByRole("button", { name: "Register Asset" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Dell Latitude 5440" })).toBeVisible();

    await page.getByRole("button", { name: "Register Asset" }).click();
    astDlg = page.locator("dialog[open]");
    await astDlg.locator("#ast-name").fill("[E2E] Epson Classroom Projector");
    await astDlg.locator("#ast-brand").fill("Epson");
    await astDlg.locator("#ast-model").fill("EB-X500");
    await astDlg.locator("#ast-sn").fill("E2E-SN-PROJ");
    await astDlg.locator("#ast-cost").fill("40000");
    await astDlg.locator("#ast-loc").fill("Room 101");
    await astDlg.locator("#ast-fin-rec").check();
    await astDlg.getByRole("button", { name: "Register Asset" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Epson Classroom Projector" })).toBeVisible();

    // 3. Asset Detail: GL Capitalization (DR 1500 / CR Bank) + Private Document Upload & 60s Signed URL
    await page
      .locator("tr", { hasText: "[E2E] Dell Latitude 5440" })
      .getByRole("link", { name: "View" })
      .click();
    await page.waitForURL("**/assets/*");

    await page.getByRole("button", { name: /Post Purchase to Finance GL/i }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Post GL Journal" }).click();
    await expect(page.getByText(/Posted asset capitalization journal/i)).toBeVisible();

    await page.locator("#adoc-title").fill("[E2E] Dell Invoice Scan");
    await page.locator("#adoc-file").setInputFiles({
      name: "dell-invoice-e2e.png",
      mimeType: "image/png",
      buffer: Buffer.from(SAMPLE_PNG_BASE64, "base64"),
    });
    await page.getByRole("button", { name: "Upload File" }).click();
    await expect(page.getByText("[E2E] Dell Invoice Scan")).toBeVisible();

    const docHref = await page
      .locator("a", { hasText: "Download (60s Signed URL)" })
      .first()
      .getAttribute("href");
    expect(docHref).toBeTruthy();
    const docRes = await page.request.get((docHref ?? "").replace("?download=1", "?mode=json"));
    expect(docRes.status()).toBe(200);
    const docJson = await docRes.json();
    expect(docJson.expiresInSeconds).toBe(60);
    expect(docJson.url).toContain("token=");

    // 4. Assignments: Issue -> Acknowledge -> Return -> Re-issue for Transfer
    await page.goto("/assets/assignments");
    await page.getByRole("button", { name: "Assign Asset" }).click();
    let asgnDlg = page.locator("dialog[open]");
    const dellOptVal = await asgnDlg
      .locator("#asgn-asset option", { hasText: "[E2E] Dell Latitude 5440" })
      .getAttribute("value");
    await asgnDlg.locator("#asgn-asset").selectOption(dellOptVal ?? "");
    const emp1OptVal = await asgnDlg
      .locator("#asgn-emp option", { hasText: "[E2E] Asset Holder One" })
      .getAttribute("value");
    await asgnDlg.locator("#asgn-emp").selectOption(emp1OptVal ?? "");
    await asgnDlg.locator("#asgn-acc").fill("65W USB-C Charger, Bag");
    await asgnDlg.getByRole("button", { name: "Confirm Assignment" }).click();
    await expect(
      page.locator("tr", { hasText: "[E2E] Dell Latitude 5440" }).first()
    ).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Dell Latitude 5440" })
      .first()
      .getByRole("button", { name: "Acknowledge" })
      .click();
    await expect(page.getByText("Asset receipt acknowledged.")).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Dell Latitude 5440" })
      .first()
      .getByRole("button", { name: "Return" })
      .click();
    const retDlg = page.locator("dialog[open]");
    await retDlg.locator("#ret-rem").fill("[E2E] Returned cleanly after workshop");
    await retDlg.getByRole("button", { name: "Confirm Return" }).click();
    await expect(page.getByText("Asset returned and register availability updated.")).toBeVisible();

    // Re-issue to Holder One so we verify Employee-to-Employee Transfer cleanly
    await page.getByRole("button", { name: "Assign Asset" }).click();
    asgnDlg = page.locator("dialog[open]");
    await asgnDlg.locator("#asgn-asset").selectOption(dellOptVal ?? "");
    await asgnDlg.locator("#asgn-emp").selectOption(emp1OptVal ?? "");
    await asgnDlg.getByRole("button", { name: "Confirm Assignment" }).click();
    await expect(page.getByText("Asset assigned to employee cleanly.")).toBeVisible();

    // 5. Transfers: Employee Handover + Classroom Location Transfer
    await page.goto("/assets/transfers");
    await page.getByRole("button", { name: "Request Transfer" }).click();
    const trDlg = page.locator("dialog[open]");
    await trDlg.locator("#tr-asset").selectOption(dellOptVal ?? "");
    await trDlg.locator("#tr-type").selectOption("employee_to_employee");
    const emp2OptVal = await trDlg
      .locator("#tr-emp option", { hasText: "[E2E] Asset Holder Two" })
      .getAttribute("value");
    await trDlg.locator("#tr-emp").selectOption(emp2OptVal ?? "");
    await trDlg.locator("#tr-loc").fill("Cloud Lab 302");
    await trDlg.locator("#tr-rem").fill("[E2E] Handover to Holder Two");
    await trDlg.getByRole("button", { name: "Submit Transfer Request" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Handover to Holder Two" })).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Handover to Holder Two" })
      .getByRole("button", { name: "Confirm" })
      .click();
    await expect(page.getByText("Asset transfer confirmed atomically.")).toBeVisible();

    // 6. Maintenance: Log -> Move Under Maintenance -> Complete -> Post Repair Expense GL (DR 5610)
    await page.goto("/assets/maintenance");
    await page.getByRole("button", { name: "Log Maintenance" }).click();
    const mntDlg = page.locator("dialog[open]");
    const projOptVal = await mntDlg
      .locator("#mnt-asset option", { hasText: "[E2E] Epson Classroom Projector" })
      .getAttribute("value");
    await mntDlg.locator("#mnt-asset").selectOption(projOptVal ?? "");
    await mntDlg.locator("#mnt-prov").fill("[E2E] Epson Care Bangalore");
    await mntDlg.locator("#mnt-cost").fill("3500");
    await mntDlg.locator("#mnt-prob").fill("[E2E] Replace projection lamp module");
    await mntDlg.getByRole("button", { name: "Submit Maintenance" }).click();
    await expect(page.locator("tr", { hasText: "[E2E] Epson Care Bangalore" })).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Epson Care Bangalore" })
      .getByRole("button", { name: "Complete" })
      .click();
    const cmpDlg = page.locator("dialog[open]");
    await cmpDlg.locator("#cmp-notes").fill("[E2E] Lamp replaced and tested");
    await cmpDlg.getByRole("button", { name: "Complete & Restore Asset" }).click();
    await expect(page.getByText(/restored to Available status/i)).toBeVisible();

    await page
      .locator("tr", { hasText: "[E2E] Epson Care Bangalore" })
      .getByRole("button", { name: "Post GL" })
      .click();
    await page
      .locator("dialog[open]")
      .getByRole("button", { name: "Post Repair Expense GL" })
      .click();
    await expect(page.getByText(/Posted repair expense journal/i)).toBeVisible();

    // 7. Warranty Alerts, Dashboard, Reports, Exports & Finance GL Equilibrium
    await page.goto("/assets/warranty");
    await expect(page.getByText("Expiring ≤30d").first()).toBeVisible();

    await page.goto("/assets");
    await expect(page.getByRole("heading", { name: /Asset & Equipment Dashboard/i })).toBeVisible();
    await expect(page.getByText(/₹95,000\.00/)).toBeVisible();

    await page.goto("/assets/reports");
    await expect(page.getByText(/₹3,500\.00/)).toBeVisible();

    for (const entity of ["assets_register", "assets_warranty"]) {
      const res = await page.request.get(`/api/exports/${entity}?format=xlsx`);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain("spreadsheetml");
    }

    await page.goto("/finance/reports");
    await expect(page.getByText("Balanced", { exact: true })).toBeVisible();
    await expect(page.getByText("₹0.00 Diff")).toBeVisible();
    await page.getByRole("button", { name: "Balance Sheet" }).click();
    await expect(page.getByText("Reconciled (₹0.00 Variance)")).toBeVisible();
  });
});
