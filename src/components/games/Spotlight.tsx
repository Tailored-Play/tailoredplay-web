"use client";

import { useState } from "react";
import Link from "next/link";
import { FavoriteButton } from "@/components/games/FavoriteButton";
import { GameFacts, GamePicture } from "@/components/games/GameCard";
import { useHostParty } from "@/components/home/PartyDoor";
import { gameText } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { Game } from "@/types/database";

/** One game fills the stage; the strip below changes it. It never moves on its own. */
export function Spotlight({ games }: { games: Game[] }) {
  const { lang, t } = useLang();
  const { host, error, isReady, isBusy } = useHostParty();
  const [index, setIndex] = useState(0);
  const game = games[index] ?? games[0];
  const text = gameText(game, lang);

  return (
    <div>
      <article className="relative flex min-h-[28rem] flex-col justify-end overflow-hidden rounded-3xl lg:min-h-[34rem]">
        <GamePicture
          key={game.id}
          src={game.thumbnail_url}
          accent={game.accent_color}
          className="absolute inset-0 h-full w-full motion-safe:animate-[stage-in_500ms_ease-out]"
        />
        <div className="absolute inset-0 bg-linear-to-t from-[#0b0e2a] via-[#0b0e2a]/75 to-transparent lg:bg-linear-to-r lg:via-[#0b0e2a]/70" />
        <FavoriteButton game={game} className="absolute right-4 top-4" />
        <div className="relative max-w-2xl p-6 sm:p-10" aria-live="polite">
          <h3 className="text-5xl sm:text-6xl">{game.title}</h3>
          <p className="mb-4 mt-4 text-xl leading-relaxed">{text.tagline || text.description}</p>
          <GameFacts game={game} />
          <div className="mt-7 flex flex-wrap gap-4">
            <button
              type="button"
              disabled={!isReady}
              onClick={() => host(game)}
              className="btn btn-sun btn-big"
            >
              {isBusy ? t("Opening...", "Abriendo...") : t("Host this game", "Crear una fiesta con este juego")}
            </button>
            <Link href={`/games/${game.slug}`} className="btn btn-big">
              {t("See how it plays", "Mirá cómo se juega")}
            </Link>
          </div>
          {error && (
            <p role="alert" className="mt-4 font-semibold text-[#ffb3c0]">
              {error}
            </p>
          )}
        </div>
      </article>
      <div
        role="group"
        aria-label={t("Choose the game on stage", "Elegí el juego del escenario")}
        className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3"
      >
        {games.map((other, i) => (
          <button
            key={other.id}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className="overflow-hidden rounded-xl border-4 border-transparent bg-[#242a5c] text-left aria-pressed:border-sun"
          >
            <GamePicture
              src={other.thumbnail_url}
              accent={other.accent_color}
              className="aspect-[16/8] w-full"
            />
            <span className="block truncate px-3 py-2 text-sm font-semibold sm:text-base">
              {other.title}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
