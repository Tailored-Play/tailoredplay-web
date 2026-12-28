"use client";

import Link from "next/link";
import { Dices, X } from "lucide-react";
import { GameFacts, GamePicture } from "@/components/games/GameCard";
import { useHostParty } from "@/components/home/PartyDoor";
import { gameText } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { useDialog } from "@/lib/use-dialog";
import { Game } from "@/types/database";

/** The game that luck chose, ready to host. */
export function RandomGame({
  game,
  onAnother,
  onClose,
}: {
  game: Game | null;
  /** Missing when there is no other game to pick. */
  onAnother?: () => void;
  onClose: () => void;
}) {
  const { lang, t } = useLang();
  const { host, error, isReady, isBusy } = useHostParty();
  const dialogRef = useDialog<HTMLDivElement>(game !== null, onClose);
  if (!game) return null;
  const text = gameText(game, lang);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night/80 p-3 sm:p-6">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="random-title"
        tabIndex={-1}
        className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl bg-surface outline-none"
      >
        <button
          type="button"
          aria-label={t("Close", "Cerrar")}
          onClick={onClose}
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-night/85 text-white"
        >
          <X className="h-6 w-6" />
        </button>
        <GamePicture
          key={game.id}
          src={game.thumbnail_url}
          accent={game.accent_color}
          className="aspect-[16/8] w-full motion-safe:animate-[stage-in_400ms_ease-out]"
        />
        <div className="p-6" aria-live="polite">
          <h2 id="random-title" className="text-3xl">
            {game.title}
          </h2>
          <p className="mb-3 mt-2 text-lg text-ink-soft">{text.tagline || text.description}</p>
          <GameFacts game={game} />
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" disabled={!isReady} onClick={() => host(game)} className="btn btn-play">
              {isBusy ? t("Opening...", "Abriendo...") : t("Host this game", "Crear una fiesta con este juego")}
            </button>
            {onAnother && (
              <button type="button" onClick={onAnother} className="btn btn-sun">
                <Dices className="h-5 w-5" aria-hidden="true" />
                {t("Pick another", "Elegir otro")}
              </button>
            )}
            <Link href={`/games/${game.slug}`} className="link inline-flex min-h-11 items-center">
              {t("See how it plays", "Mirá cómo se juega")}
            </Link>
          </div>
          {error && (
            <p role="alert" className="error-text mt-4">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
