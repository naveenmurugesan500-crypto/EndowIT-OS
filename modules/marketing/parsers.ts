export interface MetaLeadPayload {
  externalLeadId: string;
  fullName: string;
  phone: string;
  email?: string;
  city?: string;
  interestedCourse?: string;
  campaignIdExternal?: string;
  campaignName?: string;
  adsetName?: string;
  adName?: string;
  formId?: string;
  platform: "meta_ads";
  utmSource: string;
  createdTime?: string;
}

/** Parse Meta Graph API `field_data` array into normalized lead fields. */
export function parseMetaFieldData(
  leadgenId: string,
  graphData: Record<string, unknown>
): MetaLeadPayload {
  const fieldData = Array.isArray(graphData.field_data)
    ? (graphData.field_data as Array<{ name?: string; values?: string[] }>)
    : [];

  const getField = (...keys: string[]) => {
    for (const key of keys) {
      const match = fieldData.find((f) => f.name?.toLowerCase() === key.toLowerCase());
      if (match?.values?.[0]) return match.values[0].trim();
    }
    return "";
  };

  return {
    externalLeadId: leadgenId,
    fullName:
      getField("full_name", "name") ||
      `${getField("first_name")} ${getField("last_name")}`.trim() ||
      `Meta Lead ${leadgenId.slice(-4)}`,
    phone: getField("phone_number", "phone", "mobile"),
    email: getField("email"),
    city: getField("city"),
    interestedCourse: getField("course", "interested_course", "program"),
    campaignIdExternal:
      typeof graphData.campaign_id === "string" ? graphData.campaign_id : undefined,
    campaignName:
      typeof graphData.campaign_name === "string" ? graphData.campaign_name : undefined,
    adsetName:
      typeof graphData.adset_name === "string" ? graphData.adset_name : undefined,
    adName: typeof graphData.ad_name === "string" ? graphData.ad_name : undefined,
    formId: typeof graphData.form_id === "string" ? graphData.form_id : undefined,
    platform: "meta_ads",
    utmSource:
      typeof graphData.platform === "string" && graphData.platform === "ig"
        ? "instagram"
        : "facebook",
    createdTime:
      typeof graphData.created_time === "string" ? graphData.created_time : undefined,
  };
}

/** Parse and validate GAQL response shape in safe mocked unit/integration tests. */
export function parseMockedGoogleAdsSyncPayload(
  results: Array<{
    campaignId: string;
    campaignName: string;
    date: string;
    costMicros: number;
    impressions: number;
    clicks: number;
    conversions: number;
  }>
) {
  return results.map((r) => ({
    externalCampaignId: r.campaignId,
    name: r.campaignName,
    date: r.date,
    spendInr: Math.round((r.costMicros / 1_000_000) * 100) / 100,
    impressions: r.impressions,
    clicks: r.clicks,
    conversions: r.conversions,
    metricSource: "google_ads_api" as const,
  }));
}
