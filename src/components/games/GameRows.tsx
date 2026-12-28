"use client";

import { useRef } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FavoriteButton } from "@/components/games/FavoriteButton";
import { GameFacts, GamePicture } from "@/components/games/GameCard";
import { useLang } from "@/lib/i18n";
import { GameRow } from "@/lib/showcase";

/** Rows of games to browse sideways, on the dark stage. */
export function GameRows({ rows }: { rows: GameRow[] }) {
  const { t } = useLang();
  const names: Record<GameRow["key"], string> = {
    top: t("Most played right now", "Lo más jugado ahora"),
    fits: t("New to you, and right for your group", "Nuevos para vos y justos para tu grupo"),
    favorites: t("Your favorites", "Tus favoritos"),
    mine: t("You keep coming back to these", "A estos siempre volvés"),
    new: t("Just arrived", "Recién llegados"),
  };
  return (
    <div className="space-y-12">
      {rows.map((row) => (
        <Row key={row.key} row={row} name={names[row.key]} />
      ))}
    </div>
  );
}

function Row({ row, name }: { row: GameRow; name: string }) {
  const { t } = useLang();
  const list = useRef<HTMLUListElement>(null);
  const isRanked = row.key === "top";
  const move = (way: 1 | -1) =>
    list.current?.scrollBy({ left: way * list.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <section aria-labelledby={`row-${row.key}`}>
      <div className="flex items-center justify-between gap-4">
        <h3 id={`row-${row.key}`} className="text-2xl sm:text-3xl">
          {name}
        </h3>
        {row.games.length > 3 && (
          <div className="hidden gap-2 sm:flex">
            <button
              type="button"
              onClick={() => move(-1)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/25"
            >
              <ChevronLeft aria-hidden="true" />
              <span className="sr-only">{t(`${name}: back`, `${name}: atrás`)}</span>
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/25"
            >
              <ChevronRight aria-hidden="true" />
              <span className="sr-only">{t(`${name}: more`, `${name}: más`)}</span>
            </button>
          </div>
        )}
      </div>
      <ul
        ref={list}
        className="-mx-4 mt-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-3 [scrollbar-color:#5a62a0_transparent] [scrollbar-width:thin] sm:-mx-6 sm:scroll-px-6 sm:px-6"
      >
        {row.games.map((game, i) => (
          <li
            key={game.id}
            className={`flex shrink-0 snap-start items-start ${isRanked ? "w-80" : "w-64"}`}
          >
            {isRanked && (
              <span
                aria-hidden="true"
                className="-mr-3 mt-[4.4rem] w-[4.75rem] shrink-0 text-right font-display text-[7rem] font-extrabold leading-[0.8] tracking-tighter text-sun"
              >
                {i + 1}
              </span>
            )}
            <article className="group relative min-w-0 flex-1">
              <div className="relative overflow-hidden rounded-2xl">
                <GamePicture
                  src={game.thumbnail_url}
                  accent={game.accent_color}
                  className="aspect-[16/10] w-full transition-transform duration-300 group-hover:scale-105"
                />
                <FavoriteButton game={game} className="absolute right-2 top-2" />
              </div>
              <h4 className="mt-3 truncate font-display text-xl font-bold">
                <Link
                  href={`/games/${game.slug}`}
                  className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-sun"
                >
                  {game.title}
                </Link>
              </h4>
              <GameFacts game={game} />
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}
