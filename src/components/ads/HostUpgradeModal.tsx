"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { MyPasses } from "@/components/account/MyPasses";
import { PassShop } from "@/components/account/PassShop";
import { useLang } from "@/lib/i18n";
import { useDialog } from "@/lib/use-dialog";

/** Passes in a window, so a host does not have to leave the party. */
export function HostUpgradeModal({
  isOpen,
  onClose,
  inviteCode,
  onChanged,
}: {
  isOpen: boolean;
  onClose: () => void;
  inviteCode?: string;
  onChanged: () => Promise<void>;
}) {
  const { t } = useLang();
  const [isGranted, setIsGranted] = useState(false);
  const dialogRef = useDialog<HTMLDivElement>(isOpen, onClose);
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night/80 p-3 sm:p-6">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="passes-title"
        tabIndex={-1}
        className="relative max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-mist p-5 outline-none sm:p-8"
      >
        <button
          type="button"
          aria-label={t("Close", "Cerrar")}
          onClick={onClose}
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-xl hover:bg-line"
        >
          <X className="h-6 w-6" />
        </button>
        <h2 id="passes-title" className="pr-12 text-3xl">
          {isGranted
            ? t("Your pass is ready", "Tu pase está listo")
            : t("Play without ads", "Jugar sin publicidad")}
        </h2>
        {!isGranted && (
          <p className="mt-2 text-lg">
            {t(
              "Only the host needs a pass. It removes ads for everyone in the party.",
              "Solo quien organiza necesita un pase. Quita la publicidad para toda la fiesta."
            )}
          </p>
        )}
        <div className="mt-5 space-y-5">
          <MyPasses
            key={String(isGranted)}
            onlyWaiting
            onStarted={() => void onChanged()}
          />
          {!isGranted && (
            <PassShop inviteCode={inviteCode} onGranted={() => setIsGranted(true)} />
          )}
        </div>
        <button type="button" onClick={onClose} className="btn mt-6">
          {isGranted ? t("Done", "Listo") : t("Not now", "Ahora no")}
        </button>
      </div>
    </div>
  );
}
