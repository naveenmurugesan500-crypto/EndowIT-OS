"use client";

import * as React from "react";
import {
  ACCENT_PRESETS,
  DEFAULT_UI_PREFERENCES,
  mergeUiPreferences,
  type PartialUiPreferences,
  type UiPreferences,
} from "@/lib/customization/types";
import {
  resetOrganizationUiDefaultsAction,
  resetUserUiPreferencesAction,
  saveOrganizationUiDefaultsAction,
  saveUserUiPreferencesAction,
} from "@/modules/settings/customization-actions";

interface UiPreferencesContextValue {
  hasProvider: boolean;
  prefs: UiPreferences;
  orgDefaults: UiPreferences;
  userOverrides: PartialUiPreferences;
  canManageOrg: boolean;
  isSaving: boolean;
  updatePersonalPrefs: (patch: PartialUiPreferences, persist?: boolean) => Promise<void>;
  resetPersonalPrefs: () => Promise<void>;
  saveOrgDefaults: (next: UiPreferences) => Promise<{ ok: boolean; error?: string }>;
  resetOrgDefaults: () => Promise<{ ok: boolean; error?: string }>;
  toggleSidebarCollapsed: () => void;
}

const UiPreferencesContext = React.createContext<UiPreferencesContextValue>({
  hasProvider: false,
  prefs: DEFAULT_UI_PREFERENCES,
  orgDefaults: DEFAULT_UI_PREFERENCES,
  userOverrides: {},
  canManageOrg: false,
  isSaving: false,
  updatePersonalPrefs: async () => {},
  resetPersonalPrefs: async () => {},
  saveOrgDefaults: async () => ({ ok: true }),
  resetOrgDefaults: async () => ({ ok: true }),
  toggleSidebarCollapsed: () => {},
});

function applyDomPreferences(prefs: UiPreferences) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  const systemDark =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolvedDark = prefs.theme === "dark" || (prefs.theme === "system" && systemDark);

  root.dataset.theme = resolvedDark ? "dark" : "light";
  root.classList.toggle("dark", resolvedDark);

  const accent = ACCENT_PRESETS[prefs.accentColor] ?? ACCENT_PRESETS.royal_blue;
  root.style.setProperty("--accent-primary", accent.primary);
  root.style.setProperty("--accent-primary-hover", accent.hover);
  root.style.setProperty("--accent-soft-bg", resolvedDark ? "#1e293b" : accent.softBg);
  root.style.setProperty("--accent-soft-text", resolvedDark ? "#93c5fd" : accent.softText);

  root.dataset.fontFamily = prefs.fontFamily;
  root.dataset.fontSize = prefs.fontSize;
  root.dataset.layoutDensity = prefs.layoutDensity;
  root.dataset.tableDensity = prefs.tableDensity;
}

export function UiPreferencesProvider({
  initialEffective,
  initialOrgDefaults,
  initialUserOverrides,
  canManageOrg,
  children,
}: {
  initialEffective: UiPreferences;
  initialOrgDefaults: UiPreferences;
  initialUserOverrides: PartialUiPreferences;
  canManageOrg: boolean;
  children: React.ReactNode;
}) {
  const [orgDefaults, setOrgDefaults] = React.useState<UiPreferences>(initialOrgDefaults);
  const [userOverrides, setUserOverrides] =
    React.useState<PartialUiPreferences>(initialUserOverrides);
  const [isSaving, setIsSaving] = React.useState(false);

  // Coalesce & serialize persistence writes so rapid toggles never overwrite newer state out-of-order.
  const saveChainRef = React.useRef<Promise<void>>(Promise.resolve());
  const pendingPatchRef = React.useRef<PartialUiPreferences | null>(null);
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPendingPatch = React.useCallback((): Promise<void> => {
    const run = saveChainRef.current.then(async () => {
      while (pendingPatchRef.current) {
        const batch = pendingPatchRef.current;
        pendingPatchRef.current = null;
        await saveUserUiPreferencesAction(batch);
      }
      setIsSaving(false);
    });
    saveChainRef.current = run.catch(() => {
      setIsSaving(false);
    });
    return run;
  }, []);

  const enqueueUserSave = React.useCallback(
    (patch: PartialUiPreferences, debounceMs = 0): Promise<void> => {
      pendingPatchRef.current = { ...(pendingPatchRef.current ?? {}), ...patch };
      setIsSaving(true);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (debounceMs > 0) {
        return new Promise<void>((resolve) => {
          debounceTimerRef.current = setTimeout(() => {
            debounceTimerRef.current = null;
            void flushPendingPatch().then(resolve);
          }, debounceMs);
        });
      }
      return flushPendingPatch();
    },
    [flushPendingPatch]
  );

  const prefs = React.useMemo(
    () => mergeUiPreferences(orgDefaults, userOverrides),
    [orgDefaults, userOverrides]
  );
  const latestCollapsedRef = React.useRef(prefs.sidebarCollapsed);

  React.useEffect(() => {
    latestCollapsedRef.current = prefs.sidebarCollapsed;
    applyDomPreferences(prefs);
  }, [prefs]);

  React.useEffect(() => {
    if (prefs.theme !== "system" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyDomPreferences(prefs);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [prefs]);

  const updatePersonalPrefs = React.useCallback(
    async (patch: PartialUiPreferences, persist = true) => {
      setUserOverrides((prev) => ({ ...prev, ...patch }));
      if (!persist) return;
      await enqueueUserSave(patch);
    },
    [enqueueUserSave]
  );

  const resetPersonalPrefs = React.useCallback(async () => {
    setUserOverrides({});
    pendingPatchRef.current = null;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setIsSaving(true);
    const next = saveChainRef.current.then(async () => {
      try {
        await resetUserUiPreferencesAction();
      } finally {
        setIsSaving(false);
      }
    });
    saveChainRef.current = next.catch(() => {
      setIsSaving(false);
    });
    await next;
  }, []);

  const saveOrgDefaults = React.useCallback(async (next: UiPreferences) => {
    setIsSaving(true);
    try {
      const res = await saveOrganizationUiDefaultsAction(next);
      if (res.ok) {
        setOrgDefaults(next);
        return { ok: true };
      }
      return { ok: false, error: res.error };
    } finally {
      setIsSaving(false);
    }
  }, []);

  const resetOrgDefaults = React.useCallback(async () => {
    setIsSaving(true);
    try {
      const res = await resetOrganizationUiDefaultsAction();
      if (res.ok) {
        setOrgDefaults(DEFAULT_UI_PREFERENCES);
        return { ok: true };
      }
      return { ok: false, error: res.error };
    } finally {
      setIsSaving(false);
    }
  }, []);

  const toggleSidebarCollapsed = React.useCallback(() => {
    const nextVal = !latestCollapsedRef.current;
    latestCollapsedRef.current = nextVal;
    setUserOverrides((prev) => ({ ...prev, sidebarCollapsed: nextVal }));
    void enqueueUserSave({ sidebarCollapsed: nextVal }, 120);
  }, [enqueueUserSave]);

  const value = React.useMemo<UiPreferencesContextValue>(
    () => ({
      hasProvider: true,
      prefs: prefs ?? initialEffective,
      orgDefaults,
      userOverrides,
      canManageOrg,
      isSaving,
      updatePersonalPrefs,
      resetPersonalPrefs,
      saveOrgDefaults,
      resetOrgDefaults,
      toggleSidebarCollapsed,
    }),
    [
      prefs,
      initialEffective,
      orgDefaults,
      userOverrides,
      canManageOrg,
      isSaving,
      updatePersonalPrefs,
      resetPersonalPrefs,
      saveOrgDefaults,
      resetOrgDefaults,
      toggleSidebarCollapsed,
    ]
  );

  return <UiPreferencesContext.Provider value={value}>{children}</UiPreferencesContext.Provider>;
}

export function useUiPreferences() {
  return React.useContext(UiPreferencesContext);
}
