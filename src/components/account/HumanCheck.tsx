"use client";

import { useEffect, useRef, useState } from "react";
import { setHumanCheckBox } from "@/lib/human-check";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/providers/AuthProvider";

/**
 * Bottom of every page: Cloudflare's box, only for the few visitors who must click it,
 * and a way to try again when the visitor could not enter as a guest.
 */
export function HumanCheck() {
  const { t } = useLang();
  const { hasSignInFailed, refreshState } = useAuth();
  const boxRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);

  useEffect(() => {
    setHumanCheckBox(boxRef.current, setIsVisible);
    return () => setHumanCheckBox(null, () => {});
  }, []);

  const retry = async () => {
    setIsRetrying(true);
    await refreshState();
    setIsRetrying(false);
  };

  const showsFailure = hasSignInFailed && !isVisible;
  return (
    <div
      className={
        isVisible || showsFailure
          ? "fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-3xl border-2 border-link bg-surface p-5 shadow-xl"
          : "fixed bottom-0 left-0"
      }
    >
      <div role="status">
        {isVisible && (
          <p className="mb-3 font-bold">
            {t("One quick check that you are a person", "Una comprobación rápida de que sos una persona")}
          </p>
        )}
        {showsFailure && (
          <p>
            {t(
              "We could not connect you. Check your connection, turn off ad blockers for this site and try again.",
              "No pudimos conectarte. Revisá tu conexión, desactivá los bloqueadores de publicidad para este sitio y probá de nuevo."
            )}
          </p>
        )}
      </div>
      <div ref={boxRef} />
      {showsFailure && (
        <button type="button" onClick={retry} disabled={isRetrying} className="btn btn-play mt-4">
          {isRetrying ? t("One moment...", "Un momento...") : t("Try again", "Probar de nuevo")}
        </button>
      )}
    </div>
  );
}
