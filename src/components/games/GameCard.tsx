"use client";

import Link from "next/link";
import { Clock, Users } from "lucide-react";
import { FavoriteButton } from "@/components/games/FavoriteButton";
import { gameText, playersText } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { Game } from "@/types/database";

export function GameFacts({ game }: { game: Game }) {
  const { lang } = useLang();
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem] font-semibold">
      <span className="inline-flex items-center gap-1.5">
        <Users className="h-4 w-4" aria-hidden="true" />
        {playersText(game, lang)}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Clock className="h-4 w-4" aria-hidden="true" />
        {game.ideal_duration_mins} min
      </span>
    </p>
  );
}

export function GamePicture({
  src,
  accent,
  alt = "",
  className = "",
}: {
  src: string;
  accent: string;
  alt?: string;
  className?: string;
}) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={`object-cover ${className}`} />
  ) : (
    <div className={className} style={{ background: accent }} />
  );
}

/** One game across the whole page, for a short catalog. */
export function GameFeature({
  game,
  title: Title = "h3",
}: {
  game: Game;
  title?: "h2" | "h3";
}) {
  const { lang, t } = useLang();
  const text = gameText(game, lang);
  return (
    <article className="mt-6 grid overflow-hidden rounded-3xl bg-surface lg:grid-cols-[1.5fr_1fr]">
      <GamePicture
        src={game.thumbnail_url}
        accent={game.accent_color}
        className="aspect-[16/9] h-full w-full lg:aspect-auto lg:min-h-96"
      />
      <div className="flex flex-col justify-center gap-4 p-7 sm:p-10">
        <Title className="text-4xl">{game.title}</Title>
        <p className="text-lg leading-relaxed text-ink-soft">{text.description}</p>
        <GameFacts game={game} />
        <Link href={`/games/${game.slug}`} className="btn btn-sun mt-2 self-start">
          {t("See how it plays", "Mirá cómo se juega")}
        </Link>
      </div>
    </article>
  );
}

/** The whole card opens the game's page. */
export function GameCard({
  game,
  title: Title = "h3",
  inQueue = false,
  onQueue,
}: {
  game: Game;
  title?: "h2" | "h3";
  inQueue?: boolean;
  /** Shows a button that puts the game in the queue or takes it out. */
  onQueue?: () => void;
}) {
  const { lang, t } = useLang();
  const text = gameText(game, lang);
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-3xl bg-surface transition-transform duration-150 hover:-translate-y-1">
      <GamePicture
        src={game.thumbnail_url}
        accent={game.accent_color}
        className="aspect-[16/9] w-full"
      />
      <FavoriteButton game={game} className="absolute right-3 top-3" />
      <div className="h-2" style={{ background: game.accent_color }} />
      <div className="flex flex-1 flex-col gap-2 p-5">
        <Title className="text-2xl">
          <Link
            href={`/games/${game.slug}`}
            className="after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-link"
          >
            {game.title}
          </Link>
        </Title>
        <p className="flex-1 text-ink-soft">{text.tagline || text.description}</p>
        <GameFacts game={game} />
        {(game.early_access || game.coming_soon) && (
          <p className="font-semibold text-link">
            {game.early_access ? t("Early access for you", "Acceso anticipado para vos") : t("Coming soon", "Próximamente")}
          </p>
        )}
        {onQueue && (
          <button
            type="button"
            aria-pressed={inQueue}
            onClick={onQueue}
            className={`btn btn-small z-10 mt-2 self-start ${inQueue ? "btn-ink" : "btn-sun"}`}
          >
            {inQueue ? t("In your queue", "En tu lista") : t("Add to the queue", "Agregar a la lista")}
            <span className="sr-only">: {game.title}</span>
          </button>
        )}
      </div>
    </article>
  );
}
