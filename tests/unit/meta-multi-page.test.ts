import { describe, expect, it, vi, afterEach } from "vitest";
vi.mock("server-only", () => ({}));
import { encryptSensitiveValue } from "@/lib/security/pii-crypto";
import { fetchMetaLeadDetails, resolveMetaPageCredentials } from "@/modules/marketing/adapters/meta";

function createMockDb(pages: Record<string, Record<string, unknown>>) {
  return {
    from: (table: string) => {
      if (table === "marketing_integrations") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { config: { graph_api_version: "v25.0" } },
              }),
            }),
          }),
        };
      }
      if (table === "meta_pages") {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({ data: pages[val] ?? null }),
            }),
          }),
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      return {};
    },
  } as never;
}

describe("Meta Multi-Page & Multi-Ad-Account Adapter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resolves distinct encrypted Page Access Tokens independently for both Pages", async () => {
    const db = createMockDb({
      "1531339583389970": {
        id: "uuid-1",
        page_id: "1531339583389970",
        page_name: "IMMEK Softech Academy - Tambaram",
        page_access_token_encrypted: encryptSensitiveValue("EAAB_TOKEN_TAMBARAM_111"),
        is_active: true,
        token_expires_at: null,
        ad_account_ids: ["act_1001"],
      },
      "1223354087537962": {
        id: "uuid-2",
        page_id: "1223354087537962",
        page_name: "Immek Softech Academy",
        page_access_token_encrypted: encryptSensitiveValue("EAAB_TOKEN_MAIN_222"),
        is_active: true,
        token_expires_at: null,
        ad_account_ids: ["act_2001", "act_2002"],
      },
    });

    const p1 = await resolveMetaPageCredentials("1531339583389970", db);
    const p2 = await resolveMetaPageCredentials("1223354087537962", db);

    expect(p1.ok).toBe(true);
    expect(p1.accessToken).toBe("EAAB_TOKEN_TAMBARAM_111");
    expect(p1.graphApiVersion).toBe("v25.0");

    expect(p2.ok).toBe(true);
    expect(p2.accessToken).toBe("EAAB_TOKEN_MAIN_222");
    expect(p2.accessToken).not.toBe(p1.accessToken);
  });

  it("rejects disabled Pages and expired Page tokens without falling back", async () => {
    const db = createMockDb({
      "1531339583389970": {
        id: "uuid-1",
        page_id: "1531339583389970",
        page_name: "IMMEK Softech Academy - Tambaram",
        page_access_token_encrypted: encryptSensitiveValue("EAAB_TOKEN_1"),
        is_active: false,
        token_expires_at: null,
      },
      "1223354087537962": {
        id: "uuid-2",
        page_id: "1223354087537962",
        page_name: "Immek Softech Academy",
        page_access_token_encrypted: encryptSensitiveValue("EAAB_TOKEN_2"),
        is_active: true,
        token_expires_at: "2020-01-01T00:00:00.000Z",
      },
    });

    const disabledRes = await resolveMetaPageCredentials("1531339583389970", db);
    expect(disabledRes.ok).toBe(false);
    expect(disabledRes.error).toContain("disabled");

    const expiredRes = await resolveMetaPageCredentials("1223354087537962", db);
    expect(expiredRes.ok).toBe(false);
    expect(expiredRes.error).toContain("expired");
  });

  it("fetches lead details using the exact Page-specific token", async () => {
    const db = createMockDb({
      "1531339583389970": {
        id: "uuid-1",
        page_id: "1531339583389970",
        page_name: "IMMEK Softech Academy - Tambaram",
        page_access_token_encrypted: encryptSensitiveValue("EAAB_PAGE_ONE_SECRET"),
        is_active: true,
        token_expires_at: null,
      },
    });

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: "lg_999",
          campaign_name: "Tambaram Full Stack",
          field_data: [
            { name: "full_name", values: ["Arun Kumar"] },
            { name: "phone_number", values: ["+919876543210"] },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await fetchMetaLeadDetails("lg_999", db, "1531339583389970");
    expect(res.ok).toBe(true);
    expect(res.lead?.fullName).toBe("Arun Kumar");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("EAAB_PAGE_ONE_SECRET");
  });
});
