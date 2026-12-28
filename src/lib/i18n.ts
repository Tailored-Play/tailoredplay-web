"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Lang = "en" | "es";
/** Both versions sit next to each other, so neither is forgotten in a change. */
export type Translate = (en: string, es: string) => string;

const KEY = "tp_lang";
const listeners = new Set<() => void>();
let current: Lang | null = null;

function detect(): Lang {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === "en" || saved === "es") return saved;
  } catch {
    // Storage can be blocked. The browser's language still works.
  }
  return navigator.language.toLowerCase().startsWith("es") ? "es" : "en";
}

const getLang = (): Lang => (current ??= detect());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setLang(lang: Lang) {
  current = lang;
  try {
    window.localStorage.setItem(KEY, lang);
  } catch {
    // The choice lasts until the page closes
  }
  listeners.forEach((listener) => listener());
}

/** English on the server, then the visitor's language. */
export function useLang(): { lang: Lang; t: Translate } {
  const lang = useSyncExternalStore<Lang>(subscribe, getLang, () => "en");
  const t = useCallback<Translate>(
    (en, es) => (lang === "es" ? es : en),
    [lang]
  );
  return { lang, t };
}

export const formatArs = (amount: number) =>
  `$${amount.toLocaleString("es-AR", { maximumFractionDigits: 0 })} ARS`;

/** Takes a moment, or a day like 2026-12-28, which is the same day everywhere. */
export const formatDate = (iso: string, lang: Lang) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(lang === "es" ? "es-AR" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
