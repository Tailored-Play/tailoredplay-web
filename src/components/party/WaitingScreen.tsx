"use client";

import { Check, MicOff } from "lucide-react";
import { GamePicture } from "@/components/games/GameCard";
import { Logo } from "@/components/layout/Logo";
import { waitingArt } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { generateAvatarUrl } from "@/lib/identity";
import type { MatchStart } from "@/lib/use-match-start";
import type { Game } from "@/types/database";

/** The game's art over the game while it loads, until everyone is ready. */
export function WaitingScreen({ game, start }: { game: Game; start: MatchStart }) {
  const { t } = useLang();
  const { players, isReady, isLoaded, go, count, isPaused, missing } = start;
  const readyCount = players.filter((p) => p.isReady).length;

  const status = isPaused
    ? t("Waiting for players to come back", "Esperando que vuelvan los jugadores")
    : go === 1
      ? t(`Starting in ${count}`, `Empieza en ${count}`)
      : go === 2
        ? t("Starting the game", "Iniciando el juego")
        : readyCount < players.length || players.length < 2
          ? t(`${readyCount} of ${players.length} ready`, `${readyCount} de ${players.length} listos`)
          : t("Everyone is ready. The game is still loading.", "Todos están listos. El juego todavía está cargando.");

  return (
    <section
      aria-labelledby="waiting-title"
      className="absolute inset-0 z-[15] flex flex-col justify-between overflow-y-auto bg-night text-white"
    >
      <GamePicture
        src={waitingArt(game)}
        accent={game.accent_color}
        className="absolute inset-0 h-full w-full"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-night via-night/75 via-40% to-transparent" />

      <p className="on-light relative m-4 flex w-fit items-center gap-2 rounded-2xl bg-surface px-3 py-1.5 font-display text-ink font-extrabold phone-landscape:m-3">
        <Logo className="h-9 w-auto phone-landscape:h-6" />
        TailoredPlay
      </p>

      <div className="relative p-5 pt-0 sm:p-6 sm:pt-0 phone-landscape:p-4">
        <h3 id="waiting-title" className="text-4xl phone-landscape:text-2xl">
          {game.title}
        </h3>
        {!isPaused && (
          <ul aria-label={t("Players", "Jugadores")} className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            {players.map(({ id, member, isReady: isSet, isLoaded: hasGame }) => {
              const name = member.profile?.username || t("Guest", "Invitado");
              return (
                <li key={id} className="flex items-center gap-2 text-[0.9375rem] font-semibold">
                  <span className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={member.profile?.avatar_url || generateAvatarUrl(name)} alt="" className="h-8 w-8 rounded-lg" />
                    {isSet && (
                      <span className="on-light absolute -bottom-1 -right-1 rounded-full bg-sun p-0.5">
                        <Check className="h-3 w-3" strokeWidth={4} aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span>
                    <span className="block max-w-32 truncate leading-tight">{name}</span>
                    <span className="block text-sm leading-tight text-white/85">
                      {isSet
                        ? hasGame
                          ? t("Ready", "Listo")
                          : t("Ready, loading", "Listo, cargando")
                        : t("Not ready yet", "Todavía no")}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {game.needs_mute && !isPaused && (
          <p className="mt-3 flex items-center gap-2 font-semibold">
            <MicOff className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t(
              "Nobody may talk in this game. If you are in a call, mute yourself.",
              "En este juego no se puede hablar. Si estás en una llamada, silenciate."
            )}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 phone-landscape:mt-3">
          {!isReady && go === 0 && !isPaused && (
            <button type="button" onClick={start.markReady} className="btn btn-sun btn-big">
              {game.needs_mute ? t("I'm muted and ready", "Silencio y listo") : t("I'm ready", "Estoy listo")}
            </button>
          )}
          <p role="status" className="text-lg font-bold">
            {status}
          </p>
          {!isLoaded && isReady && go === 0 && (
            <p className="font-semibold text-white/85">
              {t("Your game is loading", "Tu juego está cargando")}
            </p>
          )}
          {missing !== null && (
            <button type="button" onClick={start.startNow} className="btn btn-small">
              {missing === 1
                ? t("Start without 1 player", "Empezar sin 1 jugador")
                : t(`Start without ${missing} players`, `Empezar sin ${missing} jugadores`)}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
