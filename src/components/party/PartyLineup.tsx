"use client";

import { Check } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { lineupMinutes } from "@/lib/showcase";
import { Game } from "@/types/database";

/** The games this party plays in a row, and where it stands. */
export function PartyLineup({
  lineup,
  currentId,
  playedIds,
  isHost,
  onChoose,
  onDrop,
}: {
  lineup: Game[];
  currentId: string;
  playedIds: Set<string>;
  isHost: boolean;
  onChoose: (game: Game) => void;
  onDrop: () => void;
}) {
  const { t } = useLang();
  return (
    <section aria-labelledby="lineup-title" className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="lineup-title" className="text-2xl">
          {t("Your line-up", "Tu lista de juegos")}
          <span className="ml-3 font-sans text-base font-semibold text-ink-soft">
            {lineupMinutes(lineup)} min
          </span>
        </h2>
        {isHost && (
          <button type="button" onClick={onDrop} className="link min-h-11">
            {t("Play without a line-up", "Jugar sin lista")}
          </button>
        )}
      </div>
      <ol className="mt-3 divide-y-2 divide-line">
        {lineup.map((game, i) => {
          const isNow = game.id === currentId;
          const isPlayed = playedIds.has(game.id);
          return (
            <li key={game.id} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-lg font-display text-lg font-extrabold ${
                  isNow ? "bg-sun" : "bg-mist"
                }`}
              >
                {isPlayed ? <Check className="h-5 w-5" aria-hidden="true" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-lg font-semibold">{game.title}</span>
              <span className="text-ink-soft">{game.ideal_duration_mins} min</span>
              {isNow ? (
                <span className="font-semibold">{t("Up now", "Ahora")}</span>
              ) : isHost ? (
                <button type="button" onClick={() => onChoose(game)} className="link min-h-11">
                  {isPlayed ? t("Play again", "Jugar otra vez") : t("Play this now", "Jugar este ahora")}
                  <span className="sr-only">: {game.title}</span>
                </button>
              ) : (
                isPlayed && <span>{t("Played", "Jugado")}</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
