"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/providers/AuthProvider";
import { getGames } from "@/lib/store/platform-store";
import { Game } from "@/types/database";

/** Published games, and the ones given to this visitor. `null` while loading. */
export function useGames(): { games: Game[] | null; hasFailed: boolean } {
  const [games, setGames] = useState<Game[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const userId = useAuth().profile?.id;

  useEffect(() => {
    let isCurrent = true;
    getGames(false, { userId }).then(
      (next) => {
        if (!isCurrent) return;
        setGames(next);
        setHasFailed(false);
      },
      (err) => {
        console.error("[games]", err);
        if (!isCurrent) return;
        setGames((prev) => prev ?? []);
        setHasFailed(true);
      }
    );
    return () => {
      isCurrent = false;
    };
  }, [userId]);
  return { games, hasFailed };
}
