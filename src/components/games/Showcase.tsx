"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { FavoriteButton } from "@/components/games/FavoriteButton";
import { GameFacts, GamePicture } from "@/components/games/GameCard";
import { SampleNote } from "@/components/games/SampleNote";
import { useLang } from "@/lib/i18n";
import { GameRow, showcaseRows } from "@/lib/showcase";
import { useGroup } from "@/lib/use-group";
import { useShelf } from "@/lib/use-shelf";
import { Game } from "@/types/database";

/** The games of the home page: one row, and tabs that change what it shows. */
export function Showcase({ games }: { games: Game[] }) {
  const { t } = useLang();
  const { group } = useGroup();
  const rows = showcaseRows(games, useShelf(), group);
  const [key, setKey] = useState<GameRow["key"] | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const shown = rows.find((row) => row.key === key) ?? rows[0];

  const names: Record<GameRow["key"], string> = {
    top: t("Trending", "Lo más jugado"),
    new: t("New", "Nuevos"),
    fits: t("For your group", "Para tu grupo"),
    favorites: t("Favorites", "Favoritos"),
    mine: t("You played", "Ya jugaste"),
  };
  // Arrow keys move between tabs, as in any tab bar
  const handleKeys = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = (rows.indexOf(shown) + step + rows.length) % rows.length;
    setKey(rows[next].key);
    tabs.current?.querySelectorAll("button")[next].focus();
  };

  return (
    <section aria-labelledby="games-title" className="bg-ink pb-8 pt-10 text-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <h2 id="games-title" className="text-4xl">
            {t("What are we playing?", "¿A qué jugamos?")}
          </h2>
          <Link href="/games" className="btn btn-sun">
            {t("Find games for your group", "Buscá juegos para tu grupo")}
          </Link>
        </div>
        <SampleNote />
        <div
          ref={tabs}
          role="tablist"
          aria-labelledby="games-title"
          onKeyDown={handleKeys}
          className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
        >
          {rows.map((row) => (
            <button
              key={row.key}
              type="button"
              role="tab"
              id={`tab-${row.key}`}
              aria-selected={row === shown}
              aria-controls="games-panel"
              tabIndex={row === shown ? 0 : -1}
              onClick={() => setKey(row.key)}
              className="min-h-11 shrink-0 rounded-xl px-4 font-display text-lg font-bold text-[#c9d0f0] -outline-offset-3 hover:text-white focus-visible:outline-sun aria-selected:bg-white aria-selected:text-ink"
            >
              {names[row.key]}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="games-panel" aria-labelledby={`tab-${shown.key}`}>
          <Row key={shown.key} row={shown} />
        </div>
      </div>
    </section>
  );
}

function Row({ row }: { row: GameRow }) {
  const isRanked = row.key === "top";
  return (
    <ul className="-mx-4 mt-5 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-3 [scrollbar-color:#5a62a0_transparent] [scrollbar-width:thin] motion-safe:animate-[fade-in_250ms_ease-out] sm:-mx-6 sm:scroll-px-6 sm:px-6">
      {row.games.map((game, i) => (
        <li key={game.id} className="w-64 shrink-0 snap-start">
          <article className="group relative">
            <div className="relative overflow-hidden rounded-2xl">
              <GamePicture
                src={game.thumbnail_url}
                accent={game.accent_color}
                className="aspect-[16/10] w-full transition-transform duration-300 group-hover:scale-105"
              />
              {isRanked && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 flex h-12 min-w-12 items-center justify-center rounded-tr-2xl bg-sun px-3 font-display text-3xl font-extrabold text-ink"
                >
                  {i + 1}
                </span>
              )}
              <FavoriteButton game={game} className="absolute right-2 top-2" />
            </div>
            <h3 className="mt-3 truncate text-xl">
              <Link
                href={`/games/${game.slug}`}
                className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-sun"
              >
                {game.title}
              </Link>
            </h3>
            <GameFacts game={game} />
          </article>
        </li>
      ))}
    </ul>
  );
}
