"use client";

import { MicOff } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { useDialog } from "@/lib/use-dialog";
import { Game } from "@/types/database";

/** Asks each player to mute. The game loads behind it meanwhile. */
export function MutePrompt({
  game,
  isOpen,
  onClose,
}: {
  game: Game;
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useLang();
  const dialogRef = useDialog<HTMLDivElement>(isOpen, onClose);
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-night/80 p-3">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mute-title"
        tabIndex={-1}
        className="w-full max-w-md rounded-3xl bg-surface p-6 text-center outline-none"
      >
        <MicOff className="mx-auto h-12 w-12 text-alert" aria-hidden="true" />
        <h2 id="mute-title" className="mt-3 text-3xl">
          {t("Mute your microphone", "Silenciá tu micrófono")}
        </h2>
        <p className="mt-2 text-lg leading-relaxed text-ink-soft">
          {t(
            `In ${game.title} nobody should hear the others. If you are in a call, mute yourself until the round ends.`,
            `En ${game.title} nadie debería escuchar al resto. Si están en una llamada, silenciate hasta que termine la ronda.`
          )}
        </p>
        <button type="button" onClick={onClose} className="btn btn-play btn-big mt-5">
          {t("I am muted", "Ya me silencié")}
        </button>
      </div>
    </div>
  );
}
