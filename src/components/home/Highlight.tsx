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

/** The picture takes the right half of the page, up to its edge, with the game on a card. */
export function Highlight({ game, spotlight }: HighlightProps) {
  const { lang, t } = useLang();
  const label = game?.early_access
    ? t("Early access for you", "Acceso anticipado para vos")
    : game?.coming_soon
      ? t("Coming soon", "Próximamente")
      : spotlight.stop && tabNames(t)[spotlight.stop.key];
  if (!game) return <div className="min-h-80 bg-stage-glow lg:absolute lg:inset-y-0 lg:left-[47%] lg:right-0" />;
  return (
    <div className="relative flex min-h-96 flex-col justify-end overflow-hidden lg:absolute lg:inset-y-0 lg:left-[47%] lg:right-0 lg:rounded-l-[4rem] lg:shadow-[-14px_0_0_var(--color-stage-glow)]">
      <div key={game.id} className="absolute inset-0 motion-safe:animate-[fade-in_500ms_ease-out]">
        <GamePicture src={game.thumbnail_url} accent={game.accent_color} className="h-full w-full" />
      </div>
      <div className="relative m-4 flex flex-wrap items-end justify-between gap-3 sm:m-6">
        <div className="w-full max-w-sm rounded-3xl bg-surface p-5">
          {label && <p className="font-semibold text-link">{label}</p>}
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
