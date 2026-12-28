"use client";

import { GameFacts, GamePicture } from "@/components/games/GameCard";
import { PartyLineup } from "@/components/party/PartyLineup";
import { gameText } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { Game } from "@/types/database";

/** The chosen game with its start button, and the other games to choose from. */
export function PartyLobby({
  games,
  chosen,
  lineup,
  playedIds,
  isHost,
  playerCount,
  isStarting,
  onChoose,
  onStart,
  onDropLineup,
}: {
  games: Game[];
  chosen: Game | null;
  lineup: Game[];
  playedIds: Set<string>;
  isHost: boolean;
  playerCount: number;
  isStarting: boolean;
  onChoose: (game: Game) => void;
  onStart: (game: Game) => void;
  onDropLineup: () => void;
}) {
  const { lang, t } = useLang();
  const game = chosen ?? games[0];
  if (!game) {
    return (
      <p className="card">
        {t("There are no games to play right now. Please come back soon.", "Ahora no hay juegos para jugar. Volvé pronto.")}
      </p>
    );
  }

  const text = gameText(game, lang);
  // Games with room for everyone go first
  const hasRoom = (g: Game) => g.min_players <= playerCount && playerCount <= g.max_players;
  const others = games
    .filter((g) => g.id !== game.id)
    .sort((a, b) => Number(hasRoom(b)) - Number(hasRoom(a)));
  const isTooMany = playerCount > game.max_players;
  const isTooFew = playerCount < game.min_players;

  return (
    <div className="space-y-8">
      <section aria-labelledby="chosen-title" className="overflow-hidden rounded-3xl bg-white">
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
          </div>
          {isHost ? (
            <button
              type="button"
              disabled={isTooMany || isStarting}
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
          {(isTooMany || isTooFew) && (
            <p className="font-semibold text-alert md:col-span-2">
              {isTooMany
                ? t(
                    `You are ${playerCount}, and this game is for up to ${game.max_players}.`,
                    `Son ${playerCount}, y este juego es para ${game.max_players} como máximo.`
                  )
                : t(
                    `This game is better with at least ${game.min_players} players.`,
                    `Este juego es mejor con ${game.min_players} jugadores o más.`
                  )}
            </p>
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

      {lineup.length > 1 && (
        <PartyLineup
          lineup={lineup}
          currentId={game.id}
          playedIds={playedIds}
          isHost={isHost}
          onChoose={onChoose}
          onDrop={onDropLineup}
        />
      )}

      {others.length > 0 && (
        <section aria-labelledby="others-title">
          <h2 id="others-title" className="text-2xl">
            {isHost ? t("Or play something else", "O jueguen otra cosa") : t("Other games", "Otros juegos")}
          </h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {others.map((other) => (
              <li key={other.id} className="flex flex-col overflow-hidden rounded-2xl bg-white">
                <GamePicture
                  src={other.thumbnail_url}
                  accent={other.accent_color}
                  className="aspect-[16/8] w-full"
                />
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <h3 className="text-xl">{other.title}</h3>
                  <GameFacts game={other} />
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => onChoose(other)}
                      className="btn btn-sun btn-small mt-auto self-start"
                    >
                      {t("Choose", "Elegir")}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
