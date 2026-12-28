"use client";

import { useEffect, useState } from "react";
import { getGames } from "@/lib/store/platform-store";
import { Game } from "@/types/database";

/** Published games. `null` while loading. */
export function useGames(): { games: Game[] | null; hasFailed: boolean } {
  const [games, setGames] = useState<Game[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    getGames().then(setGames, (err) => {
      console.error("[games]", err);
      setGames([]);
      setHasFailed(true);
    });
  }, []);
  return { games, hasFailed };
}
