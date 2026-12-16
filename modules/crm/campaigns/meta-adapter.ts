import "server-only";
export { computeCampaignKpis } from "./kpis";

export interface MetaGraphCampaignInsight {
  externalCampaignId: string;
  campaignName: string;
  adsetId?: string;
  adsetName?: string;
  adId?: string;
  adName?: string;
  spendInr: number;
  leadsCount: number;
  syncedAt: string;
}

export interface MetaGraphSyncResult {
  configured: boolean;
  message: string;
  insights: MetaGraphCampaignInsight[];
}

/**
 * Future Meta Graph API integration boundary.
 * Checks server-only credentials without exposing secrets or fabricating insights.
 */
export async function syncMetaCampaignInsights(): Promise<MetaGraphSyncResult> {
  const accessToken = process.env.META_GRAPH_ACCESS_TOKEN;
  const adAccountId = process.env.META_AD_ACCOUNT_ID;

  if (!accessToken || !adAccountId) {
    return {
      configured: false,
      message:
        "Meta Graph API credentials (META_GRAPH_ACCESS_TOKEN, META_AD_ACCOUNT_ID) are not configured. Using manual campaign attribution.",
      insights: [],
    };
  }

  // Future: fetch `https://graph.facebook.com/v21.0/act_${adAccountId}/insights`
  return {
    configured: true,
    message: "Meta Graph API adapter ready for scheduled sync.",
    insights: [],
  };
}
