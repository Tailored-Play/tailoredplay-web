"use client";

import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { renderSVG } from "uqr";
import { useLang } from "@/lib/i18n";

/** The party code as letter tiles, its link, and a QR for people in the same room. */
export function InvitePanel({ code, isLarge }: { code: string; isLarge: boolean }) {
  const { t } = useLang();
  const [isCopied, setIsCopied] = useState(false);
  const url = `${window.location.origin}/party/${code}`;
  const qr = useMemo(
    () => `data:image/svg+xml,${encodeURIComponent(renderSVG(url, { border: 1 }))}`,
    [url]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    } catch {
      // Some browsers block copying. The person can still copy it by hand.
      window.prompt(t("Copy this link", "Copiá este enlace"), url);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <h1
        aria-label={`${t("Party code", "Código de la fiesta")} ${code.split("").join(" ")}`}
        className="flex gap-1"
      >
        {code.split("").map((letter, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`flex items-center justify-center rounded-lg bg-surface font-extrabold shadow-[0_4px_0_var(--color-sun-deep)] ${
              isLarge ? "h-13 w-10 text-2xl sm:h-14 sm:w-11 sm:text-3xl" : "h-10 w-8 text-xl"
            }`}
          >
            {letter}
          </span>
        ))}
      </h1>
      <button type="button" onClick={handleCopy} className="btn btn-ink">
        {isCopied ? (
          <Check className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Copy className="h-5 w-5" aria-hidden="true" />
        )}
        <span aria-live="polite">
          {isCopied ? t("Link copied", "Enlace copiado") : t("Copy invite link", "Copiar invitación")}
        </span>
      </button>
      {isLarge && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={qr}
          alt={t("QR code that opens this party", "Código QR que abre esta fiesta")}
          className="h-28 w-28 rounded-xl"
        />
      )}
    </div>
  );
}
