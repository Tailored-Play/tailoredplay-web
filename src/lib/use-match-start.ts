"use client";

import { useEffect, useRef, useState } from "react";
import { shareStartState, type StartState, watchStartStates } from "@/lib/realtime/party-channel";
import { MIN_PLAYERS } from "@/lib/games";
import type { PartyMember, TailoredUnityEventDetail } from "@/types/database";

/** What the game says it is doing. A name this site does not know counts as playing. */
type MatchPhase = "waiting" | "tutorial" | "countdown" | "playing" | "ended";
const PHASES: MatchPhase[] = ["waiting", "tutorial", "countdown", "playing", "ended"];

const COUNT_FROM = 3;
/** A build from before the ready step says it runs, but never says in which phase. */
const OLD_BUILD_MS = 4000;
const REPEAT_START_MS = 2000;
/** On a bad connection a game can say "waiting" for a moment in the middle of a match. */
const COVER_AGAIN_MS = 3000;

const NOT_YET = { loaded: false, ready: false, go: 0 as const };

export interface WaitingPlayer {
  id: string;
  member: PartyMember;
  isReady: boolean;
  isLoaded: boolean;
}

/**
 * The step before a match: everyone presses "I'm ready" while their game loads, a short
 * timer runs, and then each page tells its own game to start. The pages share this through
 * the party's live channel. Whoever arrives later sees from the others that it has begun.
 */
export function useMatchStart({
  partyId,
  matchId,
  userId,
  isHost,
  isOver,
  members,
  onStart,
}: {
  partyId: string;
  matchId: string;
  userId: string;
  isHost: boolean;
  isOver: boolean;
  members: PartyMember[];
  onStart: () => void;
}) {
  const [phase, setPhase] = useState<MatchPhase | null>(null);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [isCovered, setIsCovered] = useState(true);
  const [isOldBuild, setIsOldBuild] = useState(false);
  const [isReady, setIsReady] = useState(false);
  /** 0 before, 1 while the timer runs, 2 once the match may start. It never goes back. */
  const [go, setGo] = useState<StartState["go"]>(0);
  const [count, setCount] = useState(COUNT_FROM);
  const [others, setOthers] = useState<Record<string, StartState>>({});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let coverTimer: ReturnType<typeof setTimeout> | undefined;
    const handleGame = (e: Event) => {
      const detail = (e as CustomEvent<TailoredUnityEventDetail>).detail;
      if (detail?.type === "OnUnityReady") {
        clearTimeout(timer);
        timer = setTimeout(() => setIsOldBuild(true), OLD_BUILD_MS);
      } else if (detail?.type === "MatchPhase") {
        clearTimeout(timer);
        const name = detail.payload?.phase as MatchPhase;
        const next = PHASES.includes(name) ? name : "playing";
        setPhase(next);
        if (next === "waiting") {
          coverTimer ??= setTimeout(() => setIsCovered(true), COVER_AGAIN_MS);
        } else {
          clearTimeout(coverTimer);
          coverTimer = undefined;
          setIsCovered(false);
          setHasPlayed(true);
        }
      }
    };
    window.addEventListener("TailoredUnityEvent", handleGame);
    return () => {
      clearTimeout(timer);
      clearTimeout(coverTimer);
      window.removeEventListener("TailoredUnityEvent", handleGame);
    };
  }, []);

  useEffect(
    () =>
      watchStartStates(partyId, (states) => {
        const here = Object.entries(states).filter(([id, s]) => id !== userId && s.match === matchId);
        setOthers(Object.fromEntries(here));
        setGo((now) => Math.max(now, ...here.map(([, s]) => s.go)) as StartState["go"]);
      }),
    [partyId, matchId, userId]
  );

  const isLoaded = phase !== null || isOldBuild;
  useEffect(() => {
    if (!isOver) shareStartState(partyId, userId, { match: matchId, loaded: isLoaded, ready: isReady, go });
  }, [partyId, userId, matchId, isOver, isLoaded, isReady, go]);

  const players: WaitingPlayer[] = members.map((member) => {
    const state = member.user_id === userId ? { loaded: isLoaded, ready: isReady } : (others[member.user_id] ?? NOT_YET);
    return { id: member.user_id, member, isReady: state.ready, isLoaded: state.loaded };
  });
  const set = players.filter((p) => p.isReady && p.isLoaded);
  const isEveryoneSet = set.length === players.length && set.length >= MIN_PLAYERS;
  if (isHost && go === 0 && isEveryoneSet) setGo(1);

  useEffect(() => {
    if (go !== 1) return;
    const timer = setTimeout(() => (count > 1 ? setCount(count - 1) : setGo(2)), 1000);
    return () => clearTimeout(timer);
  }, [go, count]);

  // A game that loads later, or again, is told as well. Repeats do no harm.
  const onStartRef = useRef(onStart);
  useEffect(() => {
    onStartRef.current = onStart;
  }, [onStart]);
  const mustStart = go === 2 && phase === "waiting" && !isOver;
  useEffect(() => {
    if (!mustStart) return;
    onStartRef.current();
    const timer = setInterval(() => onStartRef.current(), REPEAT_START_MS);
    return () => clearInterval(timer);
  }, [mustStart]);

  return {
    /** Whether the waiting screen covers the game. */
    isWaiting: !isOver && isCovered && !(phase === null && isOldBuild && go === 2),
    /** Too many players left during the match. The game goes on by itself when they return. */
    isPaused: hasPlayed && phase === "waiting",
    players,
    isLoaded,
    isReady,
    go,
    count,
    /** Players the host would leave behind by starting now, or null when that is not possible. */
    missing:
      isHost && go === 0 && !isEveryoneSet && set.length >= MIN_PLAYERS && isReady && isLoaded
        ? players.length - set.length
        : null,
    markReady: () => setIsReady(true),
    startNow: () => setGo((now) => (now === 0 ? 1 : now)),
  };
}

export type MatchStart = ReturnType<typeof useMatchStart>;
