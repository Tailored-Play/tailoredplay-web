"use client";

import { Shuffle, X } from "lucide-react";
import { GamePicture } from "@/components/games/GameCard";
import { useHostParty } from "@/components/home/PartyDoor";
import { useLang } from "@/lib/i18n";
import { Group, lineupMinutes, MINUTES_BETWEEN } from "@/lib/showcase";
import { Game } from "@/types/database";

/** The games of one session, in order, against the time there is. */
export function LineupPanel({
  lineup,
  group,
  onRemove,
  onShuffle,
}: {
  lineup: Game[];
  group: Group;
  onRemove: (game: Game) => void;
  onShuffle: () => void;
}) {
  const { t } = useLang();
  const { host, error, isReady, isBusy } = useHostParty();
  const total = lineupMinutes(lineup);
  const left = group.minutes ? group.minutes - total : null;

  return (
    <section
      aria-labelledby="lineup-title"
      className="rounded-3xl bg-ink p-5 text-white sm:p-6 lg:sticky lg:top-24"
    >
      <h2 id="lineup-title" className="text-2xl">
        {group.minutes
          ? t(`A line-up for your ${group.minutes} minutes`, `Una lista para tus ${group.minutes} minutos`)
          : t("Your line-up", "Tu lista de juegos")}
      </h2>
      {lineup.length === 0 ? (
        <p className="mt-3 leading-relaxed text-[#c9d0f0]">
          {t(
            "Say how much time you have and we fill it with games. Or add the ones you like.",
            "Decinos cuánto tiempo hay y lo llenamos de juegos. O agregá los que te gusten."
          )}
        </p>
      ) : (
        <>
          <ol className="mt-4 space-y-2">
            {lineup.map((game, i) => (
              <li key={game.id} className="flex items-center gap-3 rounded-2xl bg-white/10 p-2">
                <span className="w-5 text-center font-display text-xl font-extrabold text-sun">
                  {i + 1}
                </span>
                <GamePicture
                  src={game.thumbnail_url}
                  accent={game.accent_color}
                  className="h-12 w-16 shrink-0 rounded-lg"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{game.title}</span>
                  <span className="text-[0.9375rem] text-[#c9d0f0]">{game.ideal_duration_mins} min</span>
                </span>
                <button
                  type="button"
                  onClick={() => onRemove(game)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/15"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                  <span className="sr-only">{t(`Take out ${game.title}`, `Sacar ${game.title}`)}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-4 font-semibold" role="status">
            {t(`${total} minutes in total`, `${total} minutos en total`)}
            {left !== null && left > 0 && t(`, ${left} to spare`, `, sobran ${left}`)}
            {left !== null && left < 0 && t(`, ${-left} too many`, `, ${-left} de más`)}
          </p>
          {lineup.length > 1 && (
            <p className="mt-1 text-[0.9375rem] text-[#c9d0f0]">
              {t(
                `With ${MINUTES_BETWEEN} minutes between games.`,
                `Con ${MINUTES_BETWEEN} minutos entre juegos.`
              )}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!isReady}
              onClick={() =>
                host(lineup[0], {
                  players: group.players ?? Math.min(...lineup.map((g) => g.max_players)),
                  minutes: group.minutes ?? total,
                  lineup,
                })
              }
              className="btn btn-sun"
            >
              {isBusy ? t("Opening...", "Abriendo...") : t("Host this line-up", "Crear fiesta con esta lista")}
            </button>
            {group.minutes && (
              <button type="button" onClick={onShuffle} className="btn">
                <Shuffle className="h-5 w-5" aria-hidden="true" />
                {t("Another mix", "Otra combinación")}
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-4 font-semibold text-[#ffb3c0]">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
