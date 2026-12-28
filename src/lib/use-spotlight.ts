"use client";

import { useEffect, useMemo, useState } from "react";
import { GameRow } from "@/lib/showcase";
import { Game } from "@/types/database";

/** How many games of each tab take a turn. */
const GAMES_PER_TAB = 3;
const TURN_MS = 5000;
/** After someone chooses, their choice stays longer. */
const CHOSEN_MS = 15000;

interface Stop {
  key: GameRow["key"];
  game: Game;
}

/** The first games of every tab, without showing a game twice when it can be avoided. */
function getStops(rows: GameRow[]): Stop[] {
  const used = new Set<string>();
  return rows.flatMap(({ key, games }) => {
    const fresh = games.filter((game) => !used.has(game.id));
    const picks = (fresh.length ? fresh : games).slice(0, GAMES_PER_TAB);
    picks.forEach((game) => used.add(game.id));
    return picks.map((game) => ({ key, game }));
  });
}

const LESS_MOTION = "(prefers-reduced-motion: reduce)";

/** The highlighted game of the home page. It moves by itself through every tab. */
export function useSpotlight(rows: GameRow[]) {
  const stops = useMemo(() => getStops(rows), [rows]);
  const [place, setPlace] = useState<{ key: string; id: string } | null>(null);
  // Counts the choices, so choosing the same tab again starts its time again
  const [choice, setChoice] = useState(0);
  const [isChosen, setIsChosen] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  // The lists can change, for example after a heart. The place is kept when it still exists.
  const found = stops.findIndex((s) => s.key === place?.key && s.game.id === place.id);
  const sameTab = stops.findIndex((s) => s.key === place?.key);
  const index = Math.max(found, found < 0 ? sameTab : 0, 0);
  const stop = stops[index] as Stop | undefined;
  const next = stops[(index + 1) % stops.length] as Stop | undefined;

  useEffect(() => {
    if (window.matchMedia(LESS_MOTION).matches) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsStopped(true);
    }
  }, []);

  const canMove = stops.length > 1;
  useEffect(() => {
    if (!canMove || !next || isStopped || isBusy) return;
    // The next picture is ready before its turn
    if (next.game.thumbnail_url) new Image().src = next.game.thumbnail_url;
    const timer = setTimeout(
      () => {
        setIsChosen(false);
        setPlace({ key: next.key, id: next.game.id });
      },
      isChosen ? CHOSEN_MS : TURN_MS
    );
    return () => clearTimeout(timer);
  }, [canMove, next, isStopped, isBusy, isChosen, choice]);

  const choose = (to: Stop | undefined) => {
    if (!to) return;
    setPlace({ key: to.key, id: to.game.id });
    setIsChosen(true);
    setChoice((n) => n + 1);
  };

  return {
    stop,
    canMove,
    isStopped,
    toggleStopped: () => setIsStopped(!isStopped),
    /** One game forward (1) or back (-1). */
    move: (by: 1 | -1) => choose(stops[(index + by + stops.length) % stops.length]),
    chooseTab: (key: GameRow["key"]) => choose(stops.find((s) => s.key === key)),
    /** True while someone reads the row or uses it with the keyboard. */
    setIsBusy,
  };
}
export type Spotlight = ReturnType<typeof useSpotlight>;
