"use client";

import React, { useEffect, useEffectEvent, useState } from "react";
import Link from "next/link";
import { useLang } from "@/lib/i18n";

const IS_DEV = process.env.NODE_ENV === "development";

interface WebBannerAdSlotProps {
  isAdFree: boolean;
  enableWebBanners: boolean;
}

/** Our own message, in the place where a banner will go. Hidden while ads are off. */
export function WebBannerAdSlot({
  isAdFree,
  enableWebBanners,
}: WebBannerAdSlotProps) {
  const { t } = useLang();
  if (isAdFree || !enableWebBanners) return null;

  return (
    <aside
      aria-label={t("Advertisement", "Publicidad")}
      className="my-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface px-5 py-3"
    >
      <p>
        {t(
          "Ads keep TailoredPlay free. A host pass removes them for the whole party.",
          "La publicidad mantiene gratis a TailoredPlay. Un pase de anfitrión la quita para toda la fiesta."
        )}
      </p>
      <Link href="/passes" className="link inline-flex min-h-11 items-center">
        {t("See passes", "Ver pases")}
      </Link>
    </aside>
  );
}

interface AdOverlayControllerProps {
  isOpen: boolean;
  placement: string;
  isAdFree: boolean;
  isRewardedAdFree?: boolean;
  adKind?: "commercial" | "rewarded";
  isHost: boolean;
  durationSeconds?: number;
  onAdCompleted: () => void;
  onAdDismissedEarly?: () => void;
  onOpenHostUpgrade: () => void;
}

/**
 * Wraps the Unity WebGL canvas to display Google AdSense H5 Games Ads (`adBreak`)
 * or fall back to an internal 15-second House Ad / Host Upgrade countdown overlay.
 * Supports both commercial breaks (ResumeFromAd) and opt-in rewarded ads (CompleteRewardedAd).
 */
export function AdOverlayController({
  isOpen,
  placement,
  isAdFree,
  isRewardedAdFree = false,
  adKind = "commercial",
  isHost,
  durationSeconds = 15,
  onAdCompleted,
  onAdDismissedEarly,
  onOpenHostUpgrade,
}: AdOverlayControllerProps) {
  const { t } = useLang();
  const [secondsLeft, setSecondsLeft] = useState(durationSeconds);
  const [usingHouseFallback, setUsingHouseFallback] = useState(false);

  const isExempt = adKind === "rewarded" ? isRewardedAdFree : isAdFree;

  // The page passes new callbacks on every redraw. An ad break must not restart then.
  const completeAd = useEffectEvent(() => onAdCompleted());
  const dismissAd = useEffectEvent(() =>
    (onAdDismissedEarly ?? onAdCompleted)()
  );

  // Immediately resume/reward if party becomes Ad-Free while overlay is open
  useEffect(() => {
    if (isOpen && isExempt) {
      completeAd();
    }
  }, [isOpen, isExempt]);

  useEffect(() => {
    if (!isOpen || isExempt) return;

    let isFinished = false;
    let countdown: ReturnType<typeof setInterval> | undefined;

    const finish = (callback: () => void) => {
      if (isFinished) return;
      isFinished = true;
      callback();
    };
    const showPlaceholder = () => {
      if (isFinished || countdown) return;
      setSecondsLeft(durationSeconds);
      setUsingHouseFallback(true);
      countdown = setInterval(
        () => setSecondsLeft((prev) => Math.max(0, prev - 1)),
        1000
      );
    };

    const adBreak = window.adBreak;
    // Google may never answer, so the game must not depend on it
    const noAnswer = setTimeout(showPlaceholder, adBreak ? 5000 : 0);
    const adStarted = () => clearTimeout(noAnswer);

    if (adBreak && adKind === "rewarded") {
      adBreak({
        type: "reward",
        name: placement || "rewarded_bonus",
        beforeReward: (showAd: () => void) => {
          if (isFinished || countdown) return;
          adStarted();
          showAd();
        },
        adViewed: () => finish(completeAd),
        adDismissed: () => finish(dismissAd),
        adBreakDone: () => {
          adStarted();
          // No ad was available
          if (!isFinished) showPlaceholder();
        },
      });
    } else if (adBreak) {
      adBreak({
        type: placement === "preroll" ? "preroll" : "next",
        name: placement || "midgame_break",
        // Google does not accept beforeAd for a preroll
        ...(placement === "preroll" ? {} : { beforeAd: adStarted }),
        adBreakDone: () => {
          adStarted();
          finish(completeAd);
        },
      });
    }

    return () => {
      isFinished = true;
      clearTimeout(noAnswer);
      clearInterval(countdown);
      setUsingHouseFallback(false);
    };
  }, [isOpen, isExempt, adKind, placement, durationSeconds]);

  useEffect(() => {
    if (isOpen && usingHouseFallback && secondsLeft === 0) {
      completeAd();
    }
  }, [isOpen, usingHouseFallback, secondsLeft]);

  if (!isOpen || isExempt) return null;

  const isReward = adKind === "rewarded";
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-night/95 p-4 text-white">
      <div className="w-full max-w-md text-center">
        <p className="font-display text-2xl font-extrabold">
          {isReward
            ? t("Watch this to get your reward", "Mirá esto para recibir tu premio")
            : t("Short ad break", "Pausa publicitaria")}
        </p>
        <p className="mt-2 text-white/85">
          {isReward
            ? t(
                "The reward arrives when the time is up.",
                "El premio llega cuando termina el tiempo."
              )
            : t(
                "The game is paused and goes on by itself.",
                "El juego está en pausa y sigue solo."
              )}
        </p>
        <div className="mt-5 h-3 overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full bg-sun transition-all duration-1000 ease-linear"
            style={{
              width: `${((durationSeconds - secondsLeft) / durationSeconds) * 100}%`,
            }}
          />
        </div>
        <p className="mt-2 font-semibold tabular-nums">
          {isReward
            ? t(`Reward in ${secondsLeft} s`, `Premio en ${secondsLeft} s`)
            : t(`Back in ${secondsLeft} s`, `Volvemos en ${secondsLeft} s`)}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {isReward ? (
            <button
              type="button"
              onClick={onAdDismissedEarly || onAdCompleted}
              className="btn"
            >
              {t("Close without the reward", "Cerrar sin el premio")}
            </button>
          ) : isHost ? (
            <button type="button" onClick={onOpenHostUpgrade} className="btn btn-sun">
              {t("Remove ads for everyone", "Quitar la publicidad para todos")}
            </button>
          ) : (
            <p className="text-sm text-white/85">
              {t(
                "The host can remove ads for the whole party.",
                "Quien organiza puede quitar la publicidad para toda la fiesta."
              )}
            </p>
          )}
          {IS_DEV && (
            <button type="button" onClick={onAdCompleted} className="btn">
              Dev: finish now
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
