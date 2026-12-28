"use client";

import { useEffect } from "react";
import { useAuth } from "@/providers/AuthProvider";

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_CLIENT_ID;

type AdConfig = Record<string, unknown>;

declare global {
  interface Window {
    adsbygoogle?: AdConfig[];
    adBreak?: (config: AdConfig) => void;
  }
}

/**
 * Loads Google's H5 game ads. Needs both the client id from an approved AdSense
 * account and the global ads switch in the admin page. Until then the ad screens
 * show our own placeholder.
 */
export function GoogleAdsScript() {
  const { monetization } = useAuth();
  const isOn = Boolean(CLIENT_ID) && monetization.ads_enabled_globally;

  useEffect(() => {
    if (!isOn || document.getElementById("google-h5-ads")) return;
    const script = document.createElement("script");
    script.id = "google-h5-ads";
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${CLIENT_ID}`;
    if (process.env.NODE_ENV !== "production") {
      script.dataset.adbreakTest = "on";
    }
    // Only after loading: if a blocker stops the script, the placeholder is used
    script.onload = () => {
      const push = (config: AdConfig) => {
        (window.adsbygoogle = window.adsbygoogle || []).push(config);
      };
      push({ preloadAdBreaks: "on", sound: "on" });
      window.adBreak = push;
    };
    document.head.appendChild(script);
  }, [isOn]);

  return null;
}
