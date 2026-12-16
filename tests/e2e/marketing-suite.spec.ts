import { createHmac } from "node:crypto";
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

test.describe.serial("EndowIT OS — Milestone 7 Marketing Automation E2E", () => {
  test("enforces unauthenticated rejection on exports, webhooks, and honeypot spam", async ({
    browser,
  }) => {
    const anonCtx = await browser.newContext();

    const expCamp = await anonCtx.request.get(
      `${BASE}/api/exports/marketing_campaigns?format=xlsx`
    );
    expect([401, 403]).toContain(expCamp.status());

    const expAttr = await anonCtx.request.get(
      `${BASE}/api/exports/marketing_leads_attribution?format=xlsx`
    );
    expect([401, 403]).toContain(expAttr.status());

    const metaBadVerify = await anonCtx.request.get(
      `${BASE}/api/marketing/webhooks/meta?hub.mode=invalid`
    );
    expect(metaBadVerify.status()).toBe(403);

    const metaNoSvc = await anonCtx.request.get(
      `${BASE}/api/marketing/webhooks/meta?hub.mode=subscribe&hub.verify_token=bad_token&hub.challenge=123`
    );
    expect([403, 503]).toContain(metaNoSvc.status());

    const n8nUnauth = await anonCtx.request.post(`${BASE}/api/marketing/webhooks/n8n`, {
      data: { fullName: "Unauth Test", phone: "9876543210" },
    });
    expect(n8nUnauth.status()).toBe(401);

    const honeypot = await anonCtx.request.post(`${BASE}/api/marketing/capture`, {
      data: { fullName: "Spam Bot", phone: "9876543210", website_hp: "http://spam.example" },
    });
    expect(honeypot.status()).toBe(400);

    await anonCtx.close();
  });

  test("End-to-End Marketing Automation (Dashboard -> Campaigns -> Meta/Google/Website/n8n/WhatsApp -> Rules -> CRM Master)", async ({
    page,
  }) => {
    const request = page.request;
    test.setTimeout(240_000);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);

    // 1. Marketing Dashboard & Date Filters
    await page.goto("/marketing");
    await expect(page.getByRole("heading", { name: "Marketing Automation Dashboard" })).toBeVisible();
    await page.getByRole("button", { name: "Today" }).click();
    await page.waitForURL("**/marketing?preset=today");
    await page.getByRole("button", { name: "Last 30 Days" }).click();
    await page.waitForURL("**/marketing?preset=last_30_days");

    // 2. Campaigns Create & Analytics Verification
    await page.goto("/marketing/campaigns");
    await page.getByRole("button", { name: "New Campaign" }).click();
    const campDlg = page.locator("dialog[open]");
    await campDlg.getByPlaceholder("Dec Full Stack Meta Leads").fill("[E2E] Meta Full Stack Batch");
    await campDlg.locator('input[type="number"]').nth(0).fill("50000");
    await campDlg.locator('input[type="number"]').nth(1).fill("12000");
    await campDlg.getByRole("button", { name: "Save Campaign" }).click();
    await expect(page.getByText("[E2E] Meta Full Stack Batch")).toBeVisible();

    await page.goto("/marketing/analytics");
    await expect(
      page.getByText(/Platform Comparison/i)
    ).toBeVisible();
    await expect(page.getByText(/Verified Revenue/i).first()).toBeVisible();

    const exportRes = await page.request.get(`${BASE}/api/exports/marketing_campaigns?format=xlsx`);
    expect(exportRes.status()).toBe(200);

    // 3. Integrations Hub & Secret Masking
    await page.goto("/marketing/integrations");
    await expect(page.getByRole("heading", { name: "Meta Lead Ads (Graph API)" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Google Ads API" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "WhatsApp Business Cloud API" })).toBeVisible();

    // 4. Meta Configuration, Secret Masking, Challenge Verify & Signed Mocked Leadgen Webhook
    await page.goto("/marketing/integrations/meta");
    const metaVerify = "e2e_meta_verify_tok_99";
    const metaAppSec = "e2e_meta_app_sec_77";
    await page.locator('input[type="password"]').nth(0).fill(metaVerify);
    await page.locator('input[type="password"]').nth(1).fill(metaAppSec);
    await page.getByRole("button", { name: "Save Configuration" }).click();
    await expect(page.getByText(/Configuration saved cleanly/i)).toBeVisible();
    // Ensure raw verify token / app secret is masked and never rendered verbatim in DOM
    await expect(page.getByText(metaAppSec)).toHaveCount(0);

    const verifyRes = await request.get(
      `${BASE}/api/marketing/webhooks/meta?hub.mode=subscribe&hub.verify_token=${metaVerify}&hub.challenge=E2E_CHALLENGE_PASS`
    );
    expect(verifyRes.status()).toBe(200);
    expect(await verifyRes.text()).toBe("E2E_CHALLENGE_PASS");

    const metaWebhookPayload = JSON.stringify({
      object: "page",
      entry: [
        {
          id: "page_e2e_1",
          changes: [
            {
              field: "leadgen",
              value: {
                leadgen_id: "e2e_lg_10001",
                campaign_name: "[E2E] Meta Full Stack Batch",
                adset_name: "Chennai Grad",
                ad_name: "Carousel Ad 1",
                form_id: "form_e2e_1",
                field_data: [
                  { name: "full_name", values: ["[E2E] Meta Graph Lead"] },
                  { name: "phone_number", values: ["+91 98222 33445"] },
                  { name: "email", values: ["e2e.meta@example.com"] },
                ],
              },
            },
          ],
        },
      ],
    });
    const metaSig = `sha256=${createHmac("sha256", metaAppSec).update(metaWebhookPayload, "utf8").digest("hex")}`;
    const metaPost1 = await request.post(`${BASE}/api/marketing/webhooks/meta`, {
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": metaSig,
      },
      data: metaWebhookPayload,
    });
    expect(metaPost1.status()).toBe(200);
    const metaJson1 = (await metaPost1.json()) as { results: Array<{ status: string }> };
    expect(metaJson1.results[0]?.status).toBe("created");

    // Duplicate webhook replay must return duplicate without inserting another lead
    const metaPost2 = await request.post(`${BASE}/api/marketing/webhooks/meta`, {
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": metaSig,
      },
      data: metaWebhookPayload,
    });
    const metaJson2 = (await metaPost2.json()) as { results: Array<{ status: string }> };
    expect(metaJson2.results[0]?.status).toBe("duplicate");

    // 5. Google Ads Disconnected State Verification
    await page.goto("/marketing/integrations/google");
    await expect(page.getByText(/Google Ads API Disconnected/i)).toBeVisible();
    await page.getByRole("button", { name: "Test Connection" }).click();
    await expect(page.getByText(/\[disconnected\]/i)).toBeVisible();

    // 6. Website Lead Capture & Phone Normalization Duplicate Attribution Preservation
    await page.goto("/marketing/integrations/website");
    await expect(page.getByText("Website Integration Snippet")).toBeVisible();

    const webRes1 = await request.post(`${BASE}/api/marketing/capture`, {
      headers: { "Content-Type": "application/json", "X-Idempotency-Key": "e2e-web-1" },
      data: {
        fullName: "[E2E] Web Capture Student",
        phone: "+91 98333 44556",
        email: "e2e.web@example.com",
        utmSource: "website",
        utmCampaign: "[E2E] Meta Full Stack Batch",
        landingPage: "https://endowit.in/full-stack",
        whatsappOptIn: true,
      },
    });
    expect(webRes1.status()).toBe(201);

    // Same mobile with leading 0 and different UTM -> must deduplicate & keep single lead
    const webRes2 = await request.post(`${BASE}/api/marketing/capture`, {
      headers: { "Content-Type": "application/json", "X-Idempotency-Key": "e2e-web-2" },
      data: {
        fullName: "[E2E] Web Capture Duplicate",
        phone: "09833344556",
        utmSource: "organic",
        utmCampaign: "other-camp",
      },
    });
    expect(webRes2.status()).toBe(200);
    const webJson2 = (await webRes2.json()) as { status: string };
    expect(webJson2.status).toBe("duplicate");

    // 7. n8n Inbound Auth & Outbound Subscriptions
    await page.goto("/marketing/integrations/n8n");
    const n8nKey = "e2e_n8n_inbound_key_55";
    await page.locator('input[type="password"]').nth(1).fill(n8nKey);
    await page.getByRole("button", { name: "Save Configuration" }).click();
    await expect(page.getByText(/Configuration saved cleanly/i)).toBeVisible();

    const n8nInRes = await request.post(`${BASE}/api/marketing/webhooks/n8n`, {
      headers: {
        "Content-Type": "application/json",
        "X-EndowIT-Api-Key": n8nKey,
        "X-EndowIT-Idempotency-Key": "e2e-n8n-in-1",
      },
      data: {
        fullName: "[E2E] n8n Inbound Lead",
        phone: "9844455667",
        email: "e2e.n8n@example.com",
        utmCampaign: "[E2E] Meta Full Stack Batch",
      },
    });
    expect(n8nInRes.status()).toBe(200);

    // 8. Webhooks Page Subscription Creation
    await page.goto("/marketing/webhooks");
    await page.getByRole("button", { name: "Add Webhook Subscription" }).click();
    const whDlg = page.locator("dialog[open]");
    await whDlg.getByPlaceholder("n8n Lead Alert Flow").fill("[E2E] n8n Lead Hook");
    await whDlg.locator('input[type="url"]').fill("https://example.com/e2e-webhook-sink");
    await whDlg.getByRole("button", { name: "Save Subscription" }).click();
    await expect(page.getByText("[E2E] n8n Lead Hook")).toBeVisible();

    // 9. WhatsApp Cloud API Templates & Opt-out Webhook
    await page.goto("/marketing/integrations/whatsapp");
    await expect(page.getByText(/Send Official Template Message/i)).toBeVisible();

    const waStopRes = await request.post(`${BASE}/api/marketing/webhooks/whatsapp`, {
      data: {
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [{ from: "919833344556", text: { body: "STOP" } }],
                },
              },
            ],
          },
        ],
      },
    });
    expect(waStopRes.status()).toBe(200);
    const waStopJson = (await waStopRes.json()) as { optOutsProcessed: number };
    expect(waStopJson.optOutsProcessed).toBeGreaterThanOrEqual(1);

    // 10. Automation Rules & Execution Logs
    await page.goto("/marketing/automation/rules");
    await page.getByRole("button", { name: "Add Assignment Rule" }).click();
    const arDlg = page.locator("dialog[open]");
    await arDlg.getByPlaceholder("Chennai Full Stack Round Robin").fill("[E2E] Round Robin Route");
    await arDlg.getByRole("button", { name: "Save Rule" }).click();
    await expect(page.getByText("[E2E] Round Robin Route")).toBeVisible();

    await page.goto("/marketing/automation/logs");
    await expect(page.getByRole("heading", { name: "Automation Execution Logs" })).toBeVisible();
    await expect(page.getByText("[E2E] Meta Graph Lead").first()).toBeVisible();

    // 11. Settings Template Registration
    await page.goto("/marketing/settings");
    await page.getByRole("button", { name: "Register WhatsApp Template" }).click();
    const tplDlg = page.locator("dialog[open]");
    await tplDlg.getByPlaceholder("batch_orientation_welcome").fill("e2e_welcome_tpl");
    await tplDlg.locator("textarea").fill("Hello {{1}}, thank you for contacting EndowIT Academy.");
    await tplDlg.getByRole("button", { name: "Save Template" }).click();
    await expect(page.getByText("e2e_welcome_tpl")).toBeVisible();

    // 12. Verify Leads Flowed into Single CRM Master
    await page.goto("/crm");
    await expect(page.getByText("[E2E] Meta Graph Lead").first()).toBeVisible();
    await expect(page.getByText("[E2E] Web Capture Student").first()).toBeVisible();
    await expect(page.getByText("[E2E] n8n Inbound Lead").first()).toBeVisible();
  });
});
