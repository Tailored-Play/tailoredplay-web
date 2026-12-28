"use client";

import { useMemo } from "react";
import { playerRange } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { generateAvatarUrl } from "@/lib/identity";
import { Game, PartyMember, ScoreEntry } from "@/types/database";

interface Player {
  id: string;
  name: string;
  avatar: string;
  points: number;
  raw: number;
}

/** Second, first, third, as on a real podium. */
const PODIUM = [
  { place: 1, height: "h-24", color: "on-light bg-[#c9d3ee]" },
  { place: 0, height: "h-36", color: "bg-sun" },
  { place: 2, height: "h-16", color: "on-light bg-[#ffb48a]" },
];

/** Party points add up over every round and game. */
export function Standings({
  members,
  scores,
  currentUserId,
  game,
  isHost,
  canReplay,
  nextGame,
  onPlayAgain,
  onChooseGame,
  onNextGame,
}: {
  members: PartyMember[];
  scores: ScoreEntry[];
  currentUserId: string;
  game: Game | null;
  isHost: boolean;
  /** False while there are too few or too many players for the game. */
  canReplay: boolean;
  /** The next game of the queue, if there is one. */
  nextGame: Game | null;
  onPlayAgain: () => void;
  onChooseGame: () => void;
  onNextGame: (game: Game) => void;
}) {
  const { t } = useLang();
  const guest = t("Guest", "Invitado");

  const players = useMemo(() => {
    const byId = new Map<string, Player>();
    const find = (id: string, profile?: { username: string; avatar_url: string } | null) => {
      const known = byId.get(id);
      if (known) return known;
      const player: Player = {
        id,
        name: profile?.username || guest,
        avatar: profile?.avatar_url || generateAvatarUrl(profile?.username || id),
        points: 0,
        raw: 0,
      };
      byId.set(id, player);
      return player;
    };
    members.forEach((m) => find(m.user_id, m.profile));
    scores.forEach((s) => {
      const player = find(s.user_id, s.profile);
      player.points += Number(s.party_points || 0);
      player.raw += Number(s.score_value || 0);
    });
    return [...byId.values()].sort((a, b) => b.points - a.points || b.raw - a.raw);
  }, [members, scores, guest]);

  const hasPoints = scores.length > 0;
  const label = (p: Player) => (p.id === currentUserId ? `${p.name} (${t("you", "vos")})` : p.name);

  return (
    <section aria-labelledby="standings-title" className="card sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="standings-title" className="text-3xl">{t("Standings", "Posiciones")}</h2>
        {isHost && (
          <div className="flex flex-wrap gap-3">
            {game && (
              <button type="button" disabled={!canReplay} onClick={onPlayAgain} className="btn btn-sun">
                {t("Play again", "Jugar otra vez")}
              </button>
            )}
            <button
              type="button"
              onClick={onChooseGame}
              className={nextGame ? "btn" : "btn btn-play"}
            >
              {nextGame ? t("Choose another", "Elegir otro") : t("Next game", "Próximo juego")}
            </button>
            {nextGame && (
              <button type="button" onClick={() => onNextGame(nextGame)} className="btn btn-play">
                {t(`Next: ${nextGame.title}`, `Sigue: ${nextGame.title}`)}
              </button>
            )}
          </div>
        )}
      </div>

      {isHost && game && !canReplay && (
        <p className="mt-3 font-semibold text-alert">
          {t(
            `${game.title} is for ${playerRange(game)} players. Invite someone or choose another game.`,
            `${game.title} es para ${playerRange(game)} jugadores. Invitá a alguien o elegí otro juego.`
          )}
        </p>
      )}
      {game?.needs_mute && hasPoints && (
        <p className="mt-3 font-semibold">
          {t("You can turn your microphone back on.", "Ya pueden volver a activar el micrófono.")}
        </p>
      )}

      {!hasPoints ? (
        <p className="mt-6 text-lg text-ink-soft">
          {t("Points appear here after the first round.", "Los puntos aparecen acá después de la primera ronda.")}
        </p>
      ) : (
        <>
          <div aria-hidden="true" className="mx-auto mt-8 flex max-w-xl items-end justify-center gap-2 sm:gap-3">
            {PODIUM.map(({ place, height, color }) => {
              const player = players[place];
              return player ? (
                <div key={place} className="min-w-0 flex-1 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={player.avatar} alt="" className="mx-auto h-14 w-14 rounded-2xl" />
                  <p className="mt-2 truncate font-bold">{player.name}</p>
                  <div className={`mt-2 flex items-center justify-center rounded-t-2xl font-display text-4xl font-extrabold ${height} ${color}`}>
                    {place + 1}
                  </div>
                </div>
              ) : null;
            })}
          </div>
          <ol className="divide-y-2 divide-line border-t-2 border-line">
            {players.map((player, i) => (
              <li key={player.id} className="flex items-center gap-4 py-3">
                <span className="w-7 text-center font-display text-xl font-extrabold">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-lg font-semibold">{label(player)}</span>
                <span className="font-display text-xl font-extrabold">{player.points} pts</span>
              </li>
            ))}
          </ol>
          <details className="mt-3">
            <summary className="cursor-pointer py-3 font-semibold">
              {t("Every round", "Todas las rondas")}
            </summary>
            <ul className="divide-y-2 divide-line">
              {scores.map((s) => (
                <li key={s.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
                  <span>
                    <strong>{s.profile?.username || guest}</strong>, {s.game?.title},{" "}
                    {t("round", "ronda")} {s.round_number}
                  </span>
                  <span>
                    {t("score", "puntaje")} {Number(s.score_value).toLocaleString()},{" "}
                    <strong>+{s.party_points} pts</strong>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
