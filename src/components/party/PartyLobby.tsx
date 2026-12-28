"use client";

import { useState } from "react";
import { Dices, MicOff } from "lucide-react";
import { GameFacts, GamePicture } from "@/components/games/GameCard";
import { PartyQueue } from "@/components/party/PartyQueue";
import { gameText, MIN_PLAYERS, sizeProblem } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { Game } from "@/types/database";

/** The chosen game with its start button, and the other games to choose from. */
export function PartyLobby({
  games,
  chosen,
  queue,
  playedIds,
  isHost,
  playerCount,
  partySize,
  isStarting,
  onChoose,
  onStart,
  onChangeQueue,
  onRandom,
}: {
  games: Game[];
  chosen: Game | null;
  queue: Game[];
  playedIds: Set<string>;
  isHost: boolean;
  playerCount: number;
  /** How many the host expects, once they said it. Games that do not fit step aside. */
  partySize: number | null;
  isStarting: boolean;
  onChoose: (game: Game) => void;
  onStart: (game: Game) => void;
  onChangeQueue: (queue: Game[]) => void;
  onRandom: () => void;
}) {
  const { lang, t } = useLang();
  const [showsAll, setShowsAll] = useState(false);
  const fitsParty = (g: Game) => partySize === null || sizeProblem(g, partySize) === null;
  const game = chosen ?? games.find(fitsParty) ?? games[0];
  if (!game) {
    return (
      <p className="card">
        {t("There are no games to play right now. Please come back soon.", "Ahora no hay juegos para jugar. Volvé pronto.")}
      </p>
    );
  }

  const text = gameText(game, lang);
  // Games with room for everyone go first
  const canPlayNow = (g: Game) => sizeProblem(g, playerCount) === null;
  const rest = games
    .filter((g) => g.id !== game.id)
    .sort((a, b) => Number(canPlayNow(b)) - Number(canPlayNow(a)));
  const fitting = rest.filter(fitsParty);
  const hiddenCount = rest.length - fitting.length;
  const others = showsAll ? [...fitting, ...rest.filter((g) => !fitsParty(g))] : fitting;

  const problem = sizeProblem(game, playerCount);
  const needed = Math.max(MIN_PLAYERS, game.min_players);
  const problemText = !fitsParty(game)
    ? t(
        `This game does not work for ${partySize} players. Choose another one or change the party size.`,
        `Este juego no sirve para ${partySize} jugadores. Elegí otro o cambiá el tamaño de la fiesta.`
      )
    : problem === "many"
      ? t(
          `You are ${playerCount}, and this game is for up to ${game.max_players}.`,
          `Son ${playerCount}, y este juego es para ${game.max_players} como máximo.`
        )
      : problem === "few"
        ? t(
            `This game needs at least ${needed} players. Send the invite link to start.`,
            `Este juego necesita al menos ${needed} jugadores. Mandá la invitación para empezar.`
          )
        : problem === "odd"
          ? t(
              `You are ${playerCount}, and this game needs an even number of players.`,
              `Son ${playerCount}, y este juego necesita un número par de jugadores.`
            )
          : null;

  return (
    <div className="space-y-8">
      <section aria-labelledby="chosen-title" className="overflow-hidden rounded-3xl bg-surface">
        <GamePicture
          src={game.thumbnail_url}
          accent={game.accent_color}
          className="aspect-[16/7] w-full"
        />
        <div className="h-2" style={{ background: game.accent_color }} />
        <div className="grid gap-x-8 gap-y-5 p-6 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <h2 id="chosen-title" className="text-3xl">{game.title}</h2>
            <p className="mb-3 mt-2 leading-relaxed text-ink-soft">
              {text.tagline || text.description}
            </p>
            <GameFacts game={game} />
            {game.needs_mute && (
              <p className="mt-3 flex items-center gap-2 font-semibold">
                <MicOff className="h-5 w-5 shrink-0" aria-hidden="true" />
                {t("Everyone mutes their call for this one.", "Para este, todos silencian la llamada.")}
              </p>
            )}
          </div>
          {isHost ? (
            <button
              type="button"
              disabled={problem !== null || isStarting}
              onClick={() => onStart(game)}
              className="btn btn-play btn-big"
            >
              {t("Start for everyone", "Iniciar para todos")}
            </button>
          ) : (
            <p className="font-semibold">
              {t("The host starts the game.", "Quien organiza inicia el juego.")}
            </p>
          )}
          {problemText && (
            <p className="font-semibold text-alert md:col-span-2">{problemText}</p>
          )}
        </div>
        {text.steps.length > 0 && (
          <details className="border-t-2 border-line px-6">
            <summary className="cursor-pointer py-3 font-semibold">
              {t("How to play", "Cómo se juega")}
            </summary>
            <ol className="list-decimal space-y-1.5 pb-5 pl-5 leading-relaxed">
              {text.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        )}
      </section>

      {queue.length > 0 && (
        <PartyQueue
          queue={queue}
          currentId={game.id}
          playedIds={playedIds}
          isHost={isHost}
          onChoose={onChoose}
          onChange={onChangeQueue}
        />
      )}

      {rest.length > 0 && (
        <section aria-labelledby="others-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="others-title" className="text-2xl">
              {isHost ? t("Or play something else", "O jueguen otra cosa") : t("Other games", "Otros juegos")}
            </h2>
            {isHost && fitting.length > 0 && (
              <button type="button" onClick={onRandom} className="btn">
                <Dices className="h-5 w-5" aria-hidden="true" />
                {t("Random game", "Juego al azar")}
              </button>
            )}
          </div>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {others.map((other) => (
              <li key={other.id} className="flex flex-col overflow-hidden rounded-2xl bg-surface">
                <GamePicture
                  src={other.thumbnail_url}
                  accent={other.accent_color}
                  className="aspect-[16/8] w-full"
                />
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <h3 className="text-xl">{other.title}</h3>
                  <GameFacts game={other} />
                  {isHost && (
                    <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2">
                      <button
                        type="button"
                        onClick={() => onChoose(other)}
                        className="btn btn-sun btn-small"
                      >
                        {t("Choose", "Elegir")}
                        <span className="sr-only">: {other.title}</span>
                      </button>
                      {!queue.some((g) => g.id === other.id) && (
                        <button
                          type="button"
                          onClick={() => onChangeQueue([...queue, other])}
                          className="link min-h-11"
                        >
                          {t("Add to the queue", "Agregar a la lista")}
                          <span className="sr-only">: {other.title}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4">
              <p className="text-ink-soft">
                {hiddenCount === 1
                  ? t(`1 game does not work for ${partySize} players.`, `1 juego no sirve para ${partySize} jugadores.`)
                  : t(
                      `${hiddenCount} games do not work for ${partySize} players.`,
                      `${hiddenCount} juegos no sirven para ${partySize} jugadores.`
                    )}
              </p>
              <button type="button" aria-expanded={showsAll} onClick={() => setShowsAll((v) => !v)} className="link min-h-11">
                {showsAll ? t("Hide them", "Ocultarlos") : t("Show them anyway", "Mostrarlos igual")}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
