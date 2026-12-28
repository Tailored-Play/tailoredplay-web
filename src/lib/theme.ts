"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY } from "@/lib/theme-script";

export type Theme = "light" | "dark";

const listeners = new Set<() => void>();
const getTheme = (): Theme =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";
const show = (theme: Theme) => {
  document.documentElement.dataset.theme = theme;
  listeners.forEach((listener) => listener());
};

/** Follows the device until the visitor chooses. */
const followDevice = (e: MediaQueryListEvent) => {
  try {
    if (window.localStorage.getItem(THEME_KEY)) return;
  } catch {
    // Storage can be blocked. Following the device still works.
  }
  show(e.matches ? "dark" : "light");
};

const subscribe = (listener: () => void) => {
  const device = window.matchMedia("(prefers-color-scheme: dark)");
  if (listeners.size === 0) device.addEventListener("change", followDevice);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) device.removeEventListener("change", followDevice);
  };
};

export function setTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // The choice lasts until the page closes
  }
  show(theme);
}

export const useTheme = () => useSyncExternalStore<Theme>(subscribe, getTheme, () => "light");
