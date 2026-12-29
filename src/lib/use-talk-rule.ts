"use client";

import { useEffect, useState } from "react";
import type { TailoredUnityEventDetail } from "@/types/database";

/** Whether players may talk. A rule this site does not know counts as free. */
export type TalkRule = "free" | "muted";

export interface TalkState {
  rule: TalkRule;
  /** False until the game changes the rule for the first time in this round. */
  hasChanged: boolean;
}

/**
 * The talking rule that this player's own game announces. It repeats the rule every few
 * seconds, and only a change counts. A missing repeat means nothing, because browsers
 * pause hidden tabs.
 * @param round names the round on screen, or null without a game. A new one starts free.
 */
export function useTalkRule(round: string | null): TalkState {
  const [last, setLast] = useState<{ round: string; rule: TalkRule } | null>(null);

  useEffect(() => {
    if (!round) return;
    const change = (rule: TalkRule) =>
      setLast((now) => {
        const current = now?.round === round ? now.rule : "free";
        return rule === current ? now : { round, rule };
      });
    const handleGame = (e: Event) => {
      const detail = (e as CustomEvent<TailoredUnityEventDetail>).detail;
      if (detail?.type === "SetChatRule") {
        change(detail.payload?.rule === "muted" ? "muted" : "free");
      }
    };
    // A game that crashed can no longer give the chat back
    const handleCrash = (e: ErrorEvent | PromiseRejectionEvent) => {
      const error = e instanceof ErrorEvent ? e.error : e.reason;
      if (error instanceof WebAssembly.RuntimeError) change("free");
    };
    window.addEventListener("TailoredUnityEvent", handleGame);
    window.addEventListener("error", handleCrash);
    window.addEventListener("unhandledrejection", handleCrash);
    return () => {
      window.removeEventListener("TailoredUnityEvent", handleGame);
      window.removeEventListener("error", handleCrash);
      window.removeEventListener("unhandledrejection", handleCrash);
    };
  }, [round]);

  const isCurrent = last !== null && last.round === round;
  return { rule: isCurrent ? last.rule : "free", hasChanged: isCurrent };
}
