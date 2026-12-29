"use client";

import { useEffect, useState } from "react";
import type { Game, Party } from "@/types/database";

/** Long enough for a player who lost the connection to catch up and send their score. */
const LATE_SCORE_MS = 20_000;

export interface Match {
  /** The party as it was during this match. It stops changing when the match is over. */
  party: Party;
  game: Game;
  isOver: boolean;
}

/** Names one match: the same game in a later round is another match. */
export const matchKey = (match: Match) => `${match.game.id}:${match.party.current_round}`;

/**
 * The match whose game belongs on this page. When the host closes a match, its game goes on
 * unseen for a while, because late scores still count for that match and because players
 * catch up through the host's game. A new match, or leaving for the lobby halfway, ends it.
 */
export function useMatch(party: Party | null, game: Game | null): Match | null {
  const [match, setMatch] = useState<Match | null>(null);

  if (party?.status === "in_game" && game) {
    if (match?.party !== party || match.game !== game) {
      setMatch({ party, game, isOver: false });
    }
  } else if (party && match && !match.isOver) {
    setMatch(party.status === "leaderboard" ? { ...match, isOver: true } : null);
  }

  const overKey = match?.isOver ? matchKey(match) : null;
  useEffect(() => {
    if (!overKey) return;
    const timer = setTimeout(() => setMatch(null), LATE_SCORE_MS);
    return () => clearTimeout(timer);
  }, [overKey]);

  return match;
}
