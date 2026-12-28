"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { GameFacts, GamePicture } from "@/components/games/GameCard";
import { gameText } from "@/lib/games";
import { Translate, useLang } from "@/lib/i18n";
import { GameRow } from "@/lib/showcase";
import { Spotlight } from "@/lib/use-spotlight";
import { Game } from "@/types/database";

export const tabNames = (t: Translate): Record<GameRow["key"], string> => ({
  top: t("Trending", "Lo más jugado"),
  new: t("New", "Nuevos"),
  fits: t("For your group", "Para tu grupo"),
  favorites: t("Favorites", "Favoritos"),
  mine: t("You played", "Ya jugaste"),
});

/** A player's piece, seen from the side. */
function Pawn({ color, className }: { color: string; className: string }) {
  return (
    <svg viewBox="0 0 60 84" className={`pointer-events-none absolute ${className}`} aria-hidden="true">
      <ellipse cx="30" cy="77" rx="27" ry="6" fill="#14183d" opacity=".18" />
      <path
        d="M9 74c0-4 5-6 8-13 3-6 4-13 4-20h18c0 7 1 14 4 20 3 7 8 9 8 13z"
        fill={color}
      />
      <circle cx="30" cy="24" r="19" fill={color} />
      <path d="M17 19c2-6 7-9 12-9" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".55" />
    </svg>
  );
}

/** Back, stop and forward. Anything that moves by itself needs a way to stop it. */
function Controls({ spotlight }: { spotlight: Spotlight }) {
  const { t } = useLang();
  if (!spotlight.canMove) return null;
  const Toggle = spotlight.isStopped ? Play : Pause;
  const buttons = [
    { name: t("Previous game", "Juego anterior"), Icon: ChevronLeft, onClick: () => spotlight.move(-1) },
    {
      name: spotlight.isStopped ? t("Keep changing games", "Seguir cambiando") : t("Stop changing games", "Dejar de cambiar"),
      Icon: Toggle,
      onClick: spotlight.toggleStopped,
    },
    { name: t("Next game", "Juego siguiente"), Icon: ChevronRight, onClick: () => spotlight.move(1) },
  ];
  return (
    <div className="flex shrink-0">
      {buttons.map(({ name, Icon, onClick }, i) => (
        <button
          key={i}
          type="button"
          aria-label={name}
          title={name}
          onClick={onClick}
          className="flex h-11 w-9 items-center justify-center rounded-lg text-white/85 -outline-offset-3 hover:text-white focus-visible:outline-sun sm:w-11"
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

interface HighlightProps {
  /** Without the showcase there are no tabs, only the first game. */
  game: Game | null;
  spotlight: Spotlight;
}

/** The table: a screen in the middle, the players around it. */
export function TableHighlight({ game, spotlight }: HighlightProps) {
  const { t } = useLang();
  const tab = spotlight.stop && tabNames(t)[spotlight.stop.key];
  return (
    <div className="relative mx-auto w-full max-w-2xl px-8 py-14 sm:px-12">
      <div className="absolute inset-x-0 inset-y-4 rounded-[50%] bg-stage-glow" />
      <Pawn color="#ff5c7a" className="left-[16%] top-0 w-11 sm:w-14" />
      <Pawn color="#2450f0" className="right-[16%] top-0 w-11 sm:w-14" />
      <div className="relative rounded-2xl bg-night p-2.5 text-white shadow-[0_10px_0_#000424] sm:p-3">
        {game && tab && (
          <div className="flex items-center justify-between gap-3 pb-2 pl-1.5">
            <p className="min-w-0 truncate">
              <span className="mr-2.5 text-[0.9375rem] font-semibold text-sun">{tab}</span>
              <Link
                href={`/games/${game.slug}`}
                className="font-display text-xl font-bold -outline-offset-3 hover:underline focus-visible:outline-sun"
              >
                {game.title}
              </Link>
            </p>
            <Controls spotlight={spotlight} />
          </div>
        )}
        <div className="aspect-[16/10] w-full overflow-hidden rounded-lg bg-[#242a5c]">
          <GamePicture
            key={game?.id}
            src={game?.thumbnail_url ?? ""}
            accent={game?.accent_color ?? "#242a5c"}
            alt={game && !tab ? t(`${game.title}, one of the games`, `${game.title}, uno de los juegos`) : ""}
            className="h-full w-full motion-safe:animate-[fade-in_400ms_ease-out]"
          />
        </div>
      </div>
      <Pawn color="#0fa573" className="bottom-1 left-[24%] w-14 sm:w-20" />
      <Pawn color="var(--color-piece)" className="bottom-1 right-[24%] w-14 sm:w-20" />
    </div>
  );
}

/** Draft: the picture takes the right half of the page, up to its edge, with the game on a card. */
export function WideHighlight({ game, spotlight }: HighlightProps) {
  const { lang, t } = useLang();
  const tab = spotlight.stop && tabNames(t)[spotlight.stop.key];
  if (!game) return <div className="min-h-80 bg-stage-glow lg:absolute lg:inset-y-0 lg:left-[47%] lg:right-0" />;
  return (
    <div className="relative flex min-h-96 flex-col justify-end overflow-hidden lg:absolute lg:inset-y-0 lg:left-[47%] lg:right-0 lg:rounded-l-[4rem] lg:shadow-[-14px_0_0_var(--color-stage-glow)]">
      <div key={game.id} className="absolute inset-0 motion-safe:animate-[fade-in_500ms_ease-out]">
        <GamePicture src={game.thumbnail_url} accent={game.accent_color} className="h-full w-full" />
      </div>
      <div className="relative m-4 flex flex-wrap items-end justify-between gap-3 sm:m-6">
        <div className="w-full max-w-sm rounded-3xl bg-surface p-5">
          {tab && <p className="font-semibold text-link">{tab}</p>}
          <h2 className="mt-1 truncate text-3xl">{game.title}</h2>
          <p className="mb-3 mt-1.5 line-clamp-2 min-h-12 text-ink-soft">
            {gameText(game, lang).tagline || gameText(game, lang).description}
          </p>
          <GameFacts game={game} />
          <Link href={`/games/${game.slug}`} className="btn btn-sun mt-4">
            {t("See how it plays", "Mirá cómo se juega")}
            <span className="sr-only">: {game.title}</span>
          </Link>
        </div>
        {spotlight.canMove && (
          <div className="rounded-2xl bg-night/90 px-1">
            <Controls spotlight={spotlight} />
          </div>
        )}
      </div>
    </div>
  );
}
