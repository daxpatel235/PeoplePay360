"use client";

import React, { createContext, useCallback, useContext, useEffect } from "react";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { PaletteId, getPalette } from "@/lib/theme-palettes";

export type ThemeMode = "light" | "dark" | "system";
export type Density = "comfortable" | "compact";

interface ThemeSettings {
  mode: ThemeMode;
  palette: PaletteId;
  density: Density;
}

interface ThemeContextValue extends ThemeSettings {
  resolvedMode: "light" | "dark";
  setMode: (mode: ThemeMode) => void;
  setPalette: (palette: PaletteId) => void;
  setDensity: (density: Density) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const STORAGE_KEY = "peoplepay360.theme";

const DEFAULT_SETTINGS: ThemeSettings = {
  mode: "dark",
  palette: "violet",
  density: "comfortable",
};

function applyTheme(settings: ThemeSettings, systemPrefersDark: boolean) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  const resolvedMode: "light" | "dark" =
    settings.mode === "system" ? (systemPrefersDark ? "dark" : "light") : settings.mode;

  const palette = getPalette(settings.palette);
  const tokens = resolvedMode === "dark" ? palette.dark : palette.light;

  root.classList.toggle("dark", resolvedMode === "dark");
  root.setAttribute("data-theme", resolvedMode);
  root.setAttribute("data-density", settings.density);

  root.style.setProperty("--t-primary", tokens.primary);
  root.style.setProperty("--t-on-primary", tokens.onPrimary);
  root.style.setProperty("--t-primary-container", tokens.primaryContainer);
  root.style.setProperty("--t-on-primary-container", tokens.onPrimaryContainer);
  root.style.setProperty("--t-secondary", tokens.secondary);
  root.style.setProperty("--t-secondary-container", tokens.secondaryContainer);
  root.style.setProperty("--t-on-secondary-container", tokens.onSecondaryContainer);
  root.style.setProperty("--t-tertiary", tokens.tertiary);
  root.style.setProperty("--t-tertiary-container", tokens.tertiaryContainer);
  root.style.setProperty("--t-on-tertiary-container", tokens.onTertiaryContainer);

  if (resolvedMode === "dark") {
    root.style.setProperty("--t-surface", "#0b1326");
    root.style.setProperty("--t-surface-container-lowest", "#060e20");
    root.style.setProperty("--t-surface-container-low", "#131b2e");
    root.style.setProperty("--t-surface-container", "#171f33");
    root.style.setProperty("--t-surface-container-high", "#222a3d");
    root.style.setProperty("--t-surface-container-highest", "#2d3449");
    root.style.setProperty("--t-on-surface", "#dae2fd");
    root.style.setProperty("--t-on-surface-variant", "#ccc3d8");
    root.style.setProperty("--t-outline", "#958da1");
    root.style.setProperty("--t-outline-variant", "#4a4455");
    root.style.setProperty("--t-on-secondary", "#002a78");
    root.style.setProperty("--t-on-tertiary", "#003825");
  } else {
    root.style.setProperty("--t-surface", "#f7f7fb");
    root.style.setProperty("--t-surface-container-lowest", "#ffffff");
    root.style.setProperty("--t-surface-container-low", "#f1f0f6");
    root.style.setProperty("--t-surface-container", "#ebe9f3");
    root.style.setProperty("--t-surface-container-high", "#e3e1ec");
    root.style.setProperty("--t-surface-container-highest", "#dcdae6");
    root.style.setProperty("--t-on-surface", "#1b1b22");
    root.style.setProperty("--t-on-surface-variant", "#48454e");
    root.style.setProperty("--t-outline", "#79747e");
    root.style.setProperty("--t-outline-variant", "#cac4d0");
    root.style.setProperty("--t-on-secondary", "#ffffff");
    root.style.setProperty("--t-on-tertiary", "#ffffff");
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { value: settings, setValue: setSettings, hydrated } = useLocalStorage<ThemeSettings>(
    STORAGE_KEY,
    DEFAULT_SETTINGS
  );

  useEffect(() => {
    if (!hydrated) return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    applyTheme(settings, mql.matches);

    if (settings.mode !== "system") return;
    const listener = (e: MediaQueryListEvent) => applyTheme(settings, e.matches);
    mql.addEventListener("change", listener);
    return () => mql.removeEventListener("change", listener);
  }, [settings, hydrated]);

  const setMode = useCallback((mode: ThemeMode) => setSettings((s) => ({ ...s, mode })), [setSettings]);
  const setPalette = useCallback(
    (palette: PaletteId) => setSettings((s) => ({ ...s, palette })),
    [setSettings]
  );
  const setDensity = useCallback(
    (density: Density) => setSettings((s) => ({ ...s, density })),
    [setSettings]
  );

  const systemPrefersDark =
    typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolvedMode: "light" | "dark" =
    settings.mode === "system" ? (systemPrefersDark ? "dark" : "light") : settings.mode;

  return (
    <ThemeContext.Provider
      value={{ ...settings, resolvedMode, setMode, setPalette, setDensity }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx;
}
