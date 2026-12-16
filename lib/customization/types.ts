import { z } from "zod";

export const DASHBOARD_WIDGET_IDS = [
  "kpi_grid",
  "quick_links",
  "role_scope",
  "recent_audits",
] as const;

export type DashboardWidgetId = (typeof DASHBOARD_WIDGET_IDS)[number];

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  visible: boolean;
  order: number;
}

export const dashboardWidgetSchema = z.object({
  id: z.enum(DASHBOARD_WIDGET_IDS),
  visible: z.boolean(),
  order: z.number().int().min(0).max(20),
});

const uiPreferencesBaseSchema = z.object({
  theme: z.enum(["light", "dark", "system"]),
  accentColor: z.enum(["royal_blue", "navy", "indigo", "emerald", "teal", "violet"]),
  fontFamily: z.enum(["plus_jakarta", "inter", "system"]),
  fontSize: z.enum(["sm", "md", "lg"]),
  layoutDensity: z.enum(["compact", "comfortable", "spacious"]),
  tableDensity: z.enum(["compact", "default", "comfortable"]),
  sidebarCollapsed: z.boolean(),
  sidebarWidth: z.enum(["narrow", "default", "wide"]),
  defaultDashboard: z.enum([
    "/dashboard",
    "/analytics",
    "/crm/dashboard",
    "/finance",
    "/hr",
    "/marketing",
  ]),
  dateFormat: z.enum(["dd_mmm_yyyy", "dd_mm_yyyy", "yyyy_mm_dd"]),
  currencyDecimals: z.enum(["always_2", "whole", "auto"]),
  compactCurrency: z.boolean(),
  dashboardWidgets: z.array(dashboardWidgetSchema).min(1),
});

export const partialUiPreferencesSchema = uiPreferencesBaseSchema.partial();
export type PartialUiPreferences = z.infer<typeof partialUiPreferencesSchema>;

export const uiPreferencesSchema = z.object({
  theme: uiPreferencesBaseSchema.shape.theme.default("light"),
  accentColor: uiPreferencesBaseSchema.shape.accentColor.default("royal_blue"),
  fontFamily: uiPreferencesBaseSchema.shape.fontFamily.default("plus_jakarta"),
  fontSize: uiPreferencesBaseSchema.shape.fontSize.default("md"),
  layoutDensity: uiPreferencesBaseSchema.shape.layoutDensity.default("comfortable"),
  tableDensity: uiPreferencesBaseSchema.shape.tableDensity.default("default"),
  sidebarCollapsed: uiPreferencesBaseSchema.shape.sidebarCollapsed.default(false),
  sidebarWidth: uiPreferencesBaseSchema.shape.sidebarWidth.default("default"),
  defaultDashboard: uiPreferencesBaseSchema.shape.defaultDashboard.default("/dashboard"),
  dateFormat: uiPreferencesBaseSchema.shape.dateFormat.default("dd_mmm_yyyy"),
  currencyDecimals: uiPreferencesBaseSchema.shape.currencyDecimals.default("always_2"),
  compactCurrency: uiPreferencesBaseSchema.shape.compactCurrency.default(false),
  dashboardWidgets: uiPreferencesBaseSchema.shape.dashboardWidgets.default([
    { id: "kpi_grid", visible: true, order: 0 },
    { id: "quick_links", visible: true, order: 1 },
    { id: "role_scope", visible: true, order: 2 },
    { id: "recent_audits", visible: true, order: 3 },
  ]),
});

export type UiPreferences = z.infer<typeof uiPreferencesSchema>;

export const DEFAULT_UI_PREFERENCES: UiPreferences = uiPreferencesSchema.parse({});

export const ACCENT_PRESETS: Record<
  UiPreferences["accentColor"],
  {
    label: string;
    primary: string;
    hover: string;
    softBg: string;
    softText: string;
    swatch: string;
  }
> = {
  royal_blue: {
    label: "Royal Blue",
    primary: "#2563eb",
    hover: "#1d4ed8",
    softBg: "#eff6ff",
    softText: "#1d4ed8",
    swatch: "#2563eb",
  },
  navy: {
    label: "EndowIT Navy",
    primary: "#1e3a8a",
    hover: "#172554",
    softBg: "#eef2ff",
    softText: "#1e3a8a",
    swatch: "#1e3a8a",
  },
  indigo: {
    label: "Deep Indigo",
    primary: "#4f46e5",
    hover: "#4338ca",
    softBg: "#eef2ff",
    softText: "#4338ca",
    swatch: "#4f46e5",
  },
  emerald: {
    label: "Emerald Green",
    primary: "#059669",
    hover: "#047857",
    softBg: "#ecfdf5",
    softText: "#047857",
    swatch: "#059669",
  },
  teal: {
    label: "Ocean Teal",
    primary: "#0d9488",
    hover: "#0f766e",
    softBg: "#f0fdfa",
    softText: "#0f766e",
    swatch: "#0d9488",
  },
  violet: {
    label: "Slate Violet",
    primary: "#7c3aed",
    hover: "#6d28d9",
    softBg: "#f5f3ff",
    softText: "#6d28d9",
    swatch: "#7c3aed",
  },
};

export function mergeUiPreferences(
  orgDefaults: Partial<UiPreferences> | null | undefined,
  userOverrides: Partial<UiPreferences> | null | undefined
): UiPreferences {
  const safeOrg = partialUiPreferencesSchema.safeParse(orgDefaults ?? {});
  const safeUser = partialUiPreferencesSchema.safeParse(userOverrides ?? {});

  return uiPreferencesSchema.parse({
    ...DEFAULT_UI_PREFERENCES,
    ...(safeOrg.success ? safeOrg.data : {}),
    ...(safeUser.success ? safeUser.data : {}),
  });
}
