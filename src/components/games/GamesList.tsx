"use client";

import { useState } from "react";
import { GameCard, GameFeature } from "@/components/games/GameCard";
import { GroupFinder } from "@/components/games/GroupFinder";
import { QueuePanel } from "@/components/games/QueuePanel";
import { RandomGame } from "@/components/games/RandomGame";
import { SampleNote } from "@/components/games/SampleNote";
import { useLang } from "@/lib/i18n";
import { ANY_GROUP, buildQueue, gamesForGroup, isShowcaseOpen, pickRandom } from "@/lib/showcase";
import { isGameOpen } from "@/lib/games";
import { useGames } from "@/lib/use-games";
import { useGroup } from "@/lib/use-group";
import { useShelf } from "@/lib/use-shelf";
import { useTags } from "@/lib/use-tags";
import { Game } from "@/types/database";

export function GamesList() {
  const { t } = useLang();
  const { games, hasFailed } = useGames();

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <h1 className="text-5xl">{t("Games", "Juegos")}</h1>
      {games === null ? (
        <div className="mt-8 h-96 animate-pulse rounded-3xl bg-surface" />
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

/** Games that fit the group, next to the queue for the session. */
function Finder({ games }: { games: Game[] }) {
  const { t } = useLang();
  const { group, setGroup } = useGroup();
  const shelf = useShelf();
  const tags = useTags(games);
  const [mix, setMix] = useState(0);
  const [queue, setQueue] = useState<Game[]>([]);
  const [random, setRandom] = useState<Game | null>(null);

  const shown = gamesForGroup(games, group);
  const playable = shown.filter(isGameOpen);

  // Skips mixes that would show the same games again
  const makeQueue = () => {
    const key = (list: Game[]) => list.map((g) => g.id).sort().join();
    let next = mix + 1;
    let made = buildQueue(playable, group, shelf, next);
    while (next < mix + 30 && key(made) === key(queue)) {
      made = buildQueue(playable, group, shelf, ++next);
    }
    setMix(next);
    setQueue(made);
  };
  const toggle = (game: Game) =>
    setQueue(
      queue.some((g) => g.id === game.id)
        ? queue.filter((g) => g.id !== game.id)
        : [...queue, game]
    );
  const pick = () => setRandom(pickRandom(playable, shelf, random ? [random.id] : []));

  return (
    <>
      <GroupFinder
        group={group}
        tags={tags}
        onChange={setGroup}
        canPlay={playable.length > 0}
        onRandom={pick}
        onMakeQueue={() => {
          makeQueue();
          // On a phone the queue can be out of sight
          requestAnimationFrame(() =>
            document.getElementById("queue")?.scrollIntoView({ block: "nearest", behavior: "smooth" })
          );
        }}
      />
      <RandomGame
        game={random}
        onAnother={playable.length > 1 ? pick : undefined}
        onClose={() => setRandom(null)}
      />
      <div className="mt-6">
        <SampleNote />
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_23rem] lg:items-start">
        <div className="lg:order-2">
          <QueuePanel queue={queue} group={group} onChange={setQueue} onShuffle={makeQueue} />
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
                  "Try more time, or leave one of the choices open.",
                  "Probá con más tiempo o dejá alguna opción abierta."
                )}
              </p>
              <button type="button" onClick={() => setGroup(ANY_GROUP)} className="btn btn-sun mt-4">
                {t("Show every game", "Mostrar todos")}
              </button>
            </div>
          )}
          <div className="mt-5 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((game) => (
              <GameCard
                key={game.id}
                game={game}
                inQueue={queue.some((g) => g.id === game.id)}
                onQueue={isGameOpen(game) ? () => toggle(game) : undefined}
              />
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
