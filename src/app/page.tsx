"use client";

import { useMemo } from "react";
import Link from "next/link";
import { WebBannerAdSlot } from "@/components/ads/AdOverlayController";
import { GameCard, GameFeature } from "@/components/games/GameCard";
import { Showcase } from "@/components/games/Showcase";
import { TableHighlight, WideHighlight } from "@/components/home/Highlight";
import { JoinForm, useHostParty } from "@/components/home/PartyDoor";
import { hasActivePass } from "@/lib/passes";
import { useLang } from "@/lib/i18n";
import { isShowcaseOpen, showcaseRows } from "@/lib/showcase";
import { useGames } from "@/lib/use-games";
import { useGroup } from "@/lib/use-group";
import { useShelf } from "@/lib/use-shelf";
import { useSpotlight } from "@/lib/use-spotlight";
import { useAuth } from "@/providers/AuthProvider";
import { Game } from "@/types/database";

// Two looks of the first screen, to compare. The one that is not chosen goes away.
const IS_WIDE = process.env.NEXT_PUBLIC_HOME_HIGHLIGHT === "wide";
const NO_GAMES: Game[] = [];

export default function HomePage() {
  const { t } = useLang();
  const { profile, monetization } = useAuth();
  const { games, hasFailed } = useGames();
  const { host, error, isReady, isBusy } = useHostParty();
  const isOpen = isShowcaseOpen(games);
  const shelf = useShelf();
  const { group } = useGroup();
  const rows = useMemo(
    () => (isOpen ? showcaseRows(games ?? NO_GAMES, shelf, group) : []),
    [isOpen, games, shelf, group]
  );
  const spotlight = useSpotlight(rows);
  const star = spotlight.stop?.game ?? games?.find((g) => !g.coming_soon) ?? null;

  const steps = [
    {
      title: t("Open a party", "Abrí una fiesta"),
      text: t(
        "One click. You get a link, a code and a QR to share in your call or chat.",
        "Un clic. Te damos un enlace, un código y un QR para compartir en la llamada o el chat."
      ),
    },
    {
      title: t("Everyone drops in", "Entran todos"),
      text: t(
        "Guests open the link in their browser. No account, no download.",
        "Los invitados abren el enlace en su navegador. Sin cuenta y sin descargas."
      ),
    },
    {
      title: t("Pick a game and go", "Elijan un juego y listo"),
      text: t(
        "The host starts the game for everyone. Points add up from game to game.",
        "Quien organiza inicia el juego para todos. Los puntos se suman de un juego al otro."
      ),
    },
  ];

  return (
    <>
      <section className="relative overflow-hidden bg-stage">
        <div
          className={`mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:pb-24 lg:pt-16 ${
            IS_WIDE ? "" : "grid items-center gap-12 lg:grid-cols-[1fr_1.05fr]"
          }`}
        >
          <div className={IS_WIDE ? "lg:w-[44%]" : ""}>
            <h1 className="text-5xl sm:text-6xl xl:text-7xl">
              {t("Get everyone around the table", "Juntá a todos alrededor de la mesa")}
            </h1>
            <p className="mt-5 max-w-lg text-xl leading-relaxed">
              {t(
                "Party games for your team, your friends or your family. Share one link and play together in the browser.",
                "Juegos para tu equipo, tus amigos o tu familia. Compartí un enlace y jueguen juntos en el navegador."
              )}
            </p>
            <button
              type="button"
              disabled={!isReady}
              onClick={() => host()}
              className="btn btn-play btn-big mt-8"
            >
              {isBusy ? t("Opening...", "Abriendo...") : t("Host a party", "Crear una fiesta")}
            </button>
            {error && (
              <p role="alert" className="error-text mt-4">
                {error}
              </p>
            )}
            <div className="mt-9">
              <JoinForm />
            </div>
          </div>

          {!IS_WIDE && <TableHighlight game={star} spotlight={spotlight} />}
        </div>
        {IS_WIDE && <WideHighlight game={star} spotlight={spotlight} />}
      </section>

      {rows.length > 0 && <Showcase rows={rows} spotlight={spotlight} />}

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <WebBannerAdSlot
          isAdFree={!monetization.ads_enabled_globally || hasActivePass(profile)}
          enableWebBanners={monetization.enable_web_banners}
        />

        {!isOpen && (
          <section aria-labelledby="games-title" className="pt-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 id="games-title" className="text-4xl">
                {t("What are we playing?", "¿A qué jugamos?")}
              </h2>
              <Link href="/games" className="link inline-flex min-h-11 items-center">
                {t("See all games", "Ver todos los juegos")}
              </Link>
            </div>
            {games === null ? (
              <div className="mt-6 h-80 animate-pulse rounded-3xl bg-surface" />
            ) : games.length === 0 ? (
              <p className="card mt-6">
                {hasFailed
                  ? t("We could not load the games. Please reload the page.", "No pudimos cargar los juegos. Recargá la página.")
                  : t("New games are on their way.", "Hay juegos nuevos en camino.")}
              </p>
            ) : games.length === 1 ? (
              <GameFeature game={games[0]} />
            ) : (
              <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {games.slice(0, 6).map((game) => (
                  <GameCard key={game.id} game={game} />
                ))}
              </div>
            )}
          </section>
        )}

        <section aria-labelledby="how-title" className="pt-20">
          <h2 id="how-title" className="text-4xl">
            {t("Playing in under a minute", "A jugar en menos de un minuto")}
          </h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step.title}>
                <span
                  aria-hidden="true"
                  className="flex h-13 w-11 items-center justify-center rounded-lg bg-surface font-display text-2xl font-extrabold shadow-[0_4px_0_var(--color-line)]"
                >
                  {i + 1}
                </span>
                <h3 className="mt-4 text-2xl">{step.title}</h3>
                <p className="mt-2 max-w-sm leading-relaxed text-ink-soft">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid gap-6 py-20 md:grid-cols-2">
          <div className="rounded-3xl bg-play p-8 text-white">
            <h2 className="text-3xl">{t("At work", "En el trabajo")}</h2>
            <p className="mt-3 max-w-md text-lg leading-relaxed">
              {t(
                "Open a meeting, welcome someone new or close the week. Add your Meet, Zoom or Teams link to the party, so the call and the game stay together.",
                "Para abrir una reunión, recibir a alguien nuevo o cerrar la semana. Agregá el enlace de Meet, Zoom o Teams a la fiesta, y la llamada y el juego quedan juntos."
              )}
            </p>
          </div>
          <div className="rounded-3xl bg-surface p-8">
            <h2 className="text-3xl">{t("At home", "En casa")}</h2>
            <p className="mt-3 max-w-md text-lg leading-relaxed text-ink-soft">
              {t(
                "Friends in other cities, cousins on the sofa. If they can open a link on a computer, they can play. Phones work too, held sideways.",
                "Amigos en otras ciudades, primos en el sillón. Si pueden abrir un enlace en la compu, pueden jugar. También sirve el celular, de costado."
              )}
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
