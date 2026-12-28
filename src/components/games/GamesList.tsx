"use client";

import { useState } from "react";
import { GameCard, GameFeature } from "@/components/games/GameCard";
import { GroupFinder } from "@/components/games/GroupFinder";
import { LineupPanel } from "@/components/games/LineupPanel";
import { SampleNote } from "@/components/games/SampleNote";
import { useLang } from "@/lib/i18n";
import { ANY_GROUP, buildLineup, fitsGroup, Group, isShowcaseOpen } from "@/lib/showcase";
import { useGames } from "@/lib/use-games";
import { useGroup } from "@/lib/use-group";
import { useShelf } from "@/lib/use-shelf";
import { Game } from "@/types/database";

export function GamesList() {
  const { t } = useLang();
  const { games, hasFailed } = useGames();

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <h1 className="text-5xl">{t("Games", "Juegos")}</h1>
      {games === null ? (
        <div className="mt-8 h-96 animate-pulse rounded-3xl bg-white" />
      ) : games.length === 0 ? (
        <p className="card mt-8">
          {hasFailed
            ? t("We could not load the games. Please reload the page.", "No pudimos cargar los juegos. Recargá la página.")
            : t("New games are on their way.", "Hay juegos nuevos en camino.")}
        </p>
      ) : games.length === 1 ? (
        <GameFeature game={games[0]} title="h2" />
      ) : isShowcaseOpen(games) ? (
        <Finder games={games} />
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((game) => (
            <GameCard key={game.id} game={game} title="h2" />
          ))}
        </div>
      )}
    </div>
  );
}

/** Games that fit the group, next to a line-up that fits the time. */
function Finder({ games }: { games: Game[] }) {
  const { t } = useLang();
  const { group, setGroup } = useGroup();
  const { favorites } = useShelf();
  const [mix, setMix] = useState(0);
  /** Null while the suggested line-up is untouched. */
  const [ownIds, setOwnIds] = useState<string[] | null>(null);

  const shown = games.filter((game) => fitsGroup(game, group));
  const suggest = (withMix: number) =>
    group.minutes
      ? buildLineup(shown.filter((g) => !g.coming_soon), group.minutes, withMix, favorites ?? [])
      : [];
  const suggested = suggest(mix);
  const lineup = ownIds
    ? ownIds.flatMap((id) => games.find((g) => g.id === id) ?? [])
    : suggested;
  const ids = lineup.map((g) => g.id);

  const changeGroup = (next: Group) => {
    setGroup(next);
    setOwnIds(null);
  };
  // Skips mixes that would show the same games again
  const shuffle = () => {
    const key = (list: Game[]) => list.map((g) => g.id).join();
    let next = mix + 1;
    while (next < mix + 30 && key(suggest(next)) === key(suggested)) next++;
    setMix(next);
    setOwnIds(null);
  };
  const toggle = (game: Game) =>
    setOwnIds(ids.includes(game.id) ? ids.filter((id) => id !== game.id) : [...ids, game.id]);

  return (
    <>
      <GroupFinder group={group} onChange={changeGroup} />
      <div className="mt-8">
        <SampleNote />
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="lg:order-2">
          <LineupPanel
            lineup={lineup}
            group={group}
            onRemove={toggle}
            onShuffle={shuffle}
          />
        </div>
        <section aria-labelledby="results-title">
          <div role="status">
            <h2 id="results-title" className="text-2xl">
              {shown.length === games.length
                ? t(`All ${games.length} games`, `Los ${games.length} juegos`)
                : shown.length === 1
                  ? t("1 game fits your group", "1 juego va con tu grupo")
                  : t(`${shown.length} games fit your group`, `${shown.length} juegos van con tu grupo`)}
            </h2>
          </div>
          {shown.length === 0 && (
            <div className="card mt-5">
              <p className="text-lg">
                {t(
                  "Try more time, or leave one of the questions open.",
                  "Probá con más tiempo o dejá alguna pregunta abierta."
                )}
              </p>
              <button type="button" onClick={() => changeGroup(ANY_GROUP)} className="btn btn-sun mt-4">
                {t("Show every game", "Mostrar todos")}
              </button>
            </div>
          )}
          <div className="mt-5 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((game) => (
              <GameCard
                key={game.id}
                game={game}
                inLineup={ids.includes(game.id)}
                onLineup={game.coming_soon ? undefined : () => toggle(game)}
              />
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
