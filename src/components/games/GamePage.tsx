"use client";

import { useState } from "react";
import Link from "next/link";
import { GameCard, GameFacts, GamePicture } from "@/components/games/GameCard";
import { useHostParty } from "@/components/home/PartyDoor";
import { CREDITS } from "@/lib/credits";
import { gameText, isGameOpen } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { useGames } from "@/lib/use-games";
import { useTags } from "@/lib/use-tags";

export function GamePage({ slug }: { slug: string }) {
  const { lang, t } = useLang();
  const { games, hasFailed } = useGames();
  const { host, error, isReady, isBusy } = useHostParty();
  const [picture, setPicture] = useState(0);

  const game = games?.find((g) => g.slug === slug);
  const tags = useTags(game ? [game] : []);

  if (games === null) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="h-[32rem] animate-pulse rounded-3xl bg-surface" />
      </div>
    );
  }

  if (!game) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="text-4xl">
          {hasFailed
            ? t("We could not load this game", "No pudimos cargar este juego")
            : t("This game is not here", "Este juego no está acá")}
        </h1>
        <Link href="/games" className="btn btn-play mt-8">
          {t("See all games", "Ver todos los juegos")}
        </Link>
      </div>
    );
  }

  const text = gameText(game, lang);
  const pictures = game.screenshots.length ? game.screenshots : [game.thumbnail_url];
  const others = games.filter((g) => g.id !== game.id).slice(0, 3);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Link href="/games" className="link inline-flex min-h-11 items-center">
        {t("All games", "Todos los juegos")}
      </Link>

      <div className="mt-3 grid gap-10 lg:grid-cols-[1.6fr_1fr] lg:items-start">
        <div>
          <div
            className="overflow-hidden rounded-3xl p-2.5"
            style={{ background: game.accent_color }}
          >
            <GamePicture
              src={pictures[picture]}
              accent={game.accent_color}
              alt={t(`${game.title} during a match`, `${game.title} durante una partida`)}
              className="aspect-video w-full rounded-2xl"
            />
          </div>
          {pictures.length > 1 && (
            <div className="mt-3 grid grid-cols-3 gap-3">
              {pictures.map((src, i) => (
                <button
                  key={src}
                  type="button"
                  aria-pressed={i === picture}
                  aria-label={t(`Picture ${i + 1}`, `Imagen ${i + 1}`)}
                  onClick={() => setPicture(i)}
                  className="overflow-hidden rounded-xl border-4 border-transparent aria-pressed:border-link"
                >
                  <GamePicture
                    src={src}
                    accent={game.accent_color}
                    className="aspect-video w-full"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:sticky lg:top-24">
          <h1 className="text-5xl xl:text-6xl">{game.title}</h1>
          {text.tagline && <p className="mt-4 text-xl font-semibold">{text.tagline}</p>}
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">{text.description}</p>
          <div className="mt-5">
            <GameFacts game={game} />
          </div>
          {tags.length > 0 && (
            <ul aria-label={t("Kind of game", "Tipo de juego")} className="mt-4 flex flex-wrap gap-2">
              {tags.map((tag) => (
                <li key={tag.id} className="rounded-full bg-surface px-3.5 py-1.5 text-[0.9375rem] font-semibold">
                  {(lang === "es" && tag.name_es) || tag.name}
                </li>
              ))}
            </ul>
          )}
          {game.early_access && (
            <p className="mt-7 text-lg font-semibold text-link">
              {t("Early access for you", "Acceso anticipado para vos")}
            </p>
          )}
          {!isGameOpen(game) ? (
            <p className="mt-7 text-lg font-semibold text-link">
              {t("Coming soon", "Próximamente")}
            </p>
          ) : (
            <button
              type="button"
              disabled={!isReady}
              onClick={() => host(game)}
              className="btn btn-play btn-big mt-7"
            >
              {isBusy ? t("Opening...", "Abriendo...") : t("Host this game", "Crear una fiesta con este juego")}
            </button>
          )}
          {error && (
            <p role="alert" className="error-text mt-4">
              {error}
            </p>
          )}
        </div>
      </div>

      {text.steps.length > 0 && (
        <section aria-labelledby="play-title" className="mt-16 max-w-3xl">
          <h2 id="play-title" className="text-3xl">
            {t("How to play", "Cómo se juega")}
          </h2>
          <ol className="mt-5 space-y-3">
            {text.steps.map((step, i) => (
              <li key={step} className="flex items-start gap-4 rounded-2xl bg-surface p-4 text-lg">
                <span
                  aria-hidden="true"
                  className="font-display text-2xl font-extrabold leading-7 text-link"
                >
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </section>
      )}

      {CREDITS[game.slug] && (
        <p className="mt-8">
          <Link href={`/credits#${game.slug}`} className="link">
            {t("Credits of this game", "Créditos de este juego")}
          </Link>
        </p>
      )}

      {others.length > 0 && (
        <section aria-labelledby="others-title" className="mt-16">
          <h2 id="others-title" className="text-3xl">
            {t("More games", "Más juegos")}
          </h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((other) => (
              <GameCard key={other.id} game={other} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
