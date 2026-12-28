"use client";

import { useState } from "react";
import { GameCard, GameFeature } from "@/components/games/GameCard";
import { fitsParty } from "@/lib/games";
import { useLang } from "@/lib/i18n";
import { useGames } from "@/lib/use-games";

const GROUPS = [2, 4, 6, 8, 12, 16];
const MINUTES = [10, 15, 30];

export function GamesList() {
  const { t } = useLang();
  const { games, hasFailed } = useGames();
  const [players, setPlayers] = useState("");
  const [minutes, setMinutes] = useState("");

  const shown = (games ?? []).filter((game) =>
    players
      ? fitsParty(game, Number(players), Number(minutes) || Infinity)
      : !minutes || game.ideal_duration_mins <= Number(minutes)
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h1 className="text-5xl">{t("Games", "Juegos")}</h1>
        {/* Filters only help once there is something to choose from */}
        {games && games.length > 3 && (
          <div className="flex flex-wrap gap-3">
            <label className="field-label">
              {t("How many are you?", "¿Cuántos son?")}
              <select
                value={players}
                onChange={(e) => setPlayers(e.target.value)}
                className="field mt-1"
              >
                <option value="">{t("Any number", "Cualquier cantidad")}</option>
                {GROUPS.map((n) => (
                  <option key={n} value={n}>
                    {n} {t("players", "jugadores")}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              {t("How long?", "¿Cuánto tiempo?")}
              <select
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="field mt-1"
              >
                <option value="">{t("Any length", "Cualquier duración")}</option>
                {MINUTES.map((n) => (
                  <option key={n} value={n}>
                    {t(`Up to ${n} min`, `Hasta ${n} min`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {games === null ? (
        <div className="mt-8 h-96 animate-pulse rounded-3xl bg-white" />
      ) : games.length === 0 ? (
        <p className="card mt-8">
          {hasFailed
            ? t("We could not load the games. Please reload the page.", "No pudimos cargar los juegos. Recargá la página.")
            : t("New games are on their way.", "Hay juegos nuevos en camino.")}
        </p>
      ) : shown.length === 0 ? (
        <div className="card mt-8">
          <p className="text-lg">
            {t("No game fits that group yet.", "Todavía no hay un juego para ese grupo.")}
          </p>
          <button
            type="button"
            onClick={() => {
              setPlayers("");
              setMinutes("");
            }}
            className="btn btn-sun mt-4"
          >
            {t("Show every game", "Mostrar todos")}
          </button>
        </div>
      ) : games.length === 1 ? (
        <GameFeature game={games[0]} title="h2" />
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((game) => (
            <GameCard key={game.id} game={game} />
          ))}
        </div>
      )}
    </div>
  );
}
