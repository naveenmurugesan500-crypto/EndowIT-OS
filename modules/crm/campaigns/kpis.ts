/**
 * Pure KPI calculation helper for campaign analytics (CPL, CPA, Conversion Rate).
 */
export function computeCampaignKpis(params: {
  spendInr: number;
  leadsGenerated: number;
  admissionsCount: number;
}) {
  const costPerLeadInr =
    params.leadsGenerated > 0
      ? Math.round((params.spendInr / params.leadsGenerated) * 100) / 100
      : 0;
  const costPerAdmissionInr =
    params.admissionsCount > 0
      ? Math.round((params.spendInr / params.admissionsCount) * 100) / 100
      : 0;
  const conversionRatePct =
    params.leadsGenerated > 0
      ? Math.round((params.admissionsCount / params.leadsGenerated) * 10000) / 100
      : 0;

  return { costPerLeadInr, costPerAdmissionInr, conversionRatePct };
}
